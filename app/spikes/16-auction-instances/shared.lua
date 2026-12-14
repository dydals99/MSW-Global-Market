-- Maker server_main. 두 호출자는 메모리 캐시를 공유하지 않는다.
if not Environment:IsMakerPlay() then return end
local v3 = _AuctionSharedStorage
local key = ""
local a,b = {},{}
local function check(x,msg)
    if not x then error(msg) end
end

local function clean(key)
    local ds=_AuctionSharedStorage:Store()
    local function rows()
        local code,pages=ds:GetPagesAndWait(key)
        assert(code==0)
        local found={}
        while true do
            for _,item in pairs(pages:GetCurrentPageDatas()) do
                assert(string.sub(item.KeyInfo.Key,1,#key)==key)
                table.insert(found,item.KeyInfo.Key)
            end
            if pages.IsLastPage then break end
            assert(pages:LoadNextPageAndWait()==0)
            pages:MoveToNextPageAndWait()
        end
        return found
    end
    local keys=rows()
    for i=1,#keys,100 do
        local batch={}
        for j=i,math.min(i+99,#keys) do table.insert(batch,keys[j]) end
        assert(ds:BatchDeleteAndWait(batch)==0)
    end
    assert(#rows()==0)
    log("[Cross] cleanup="..#keys)
end

local function call(cache,who,path,body)
    local p = body or {}
    p.playerId = who
    local r = v3:Execute(key,"/v1/"..path,p,cache)
    check(r.ok,path.." "..tostring(r.code))
    return r
end
local function list(item,qty,unitPrice,id)
    return call(a,"s","listings/create",{instanceId=item.id,qty=qty,unitPrice=unitPrice,requestId=id}).listingId
end
local function order(who,id,qty,request)
    return {playerId=who,listingId=id,qty=qty,requestId=request}
end
local function buy(cache,p)
    return v3:Execute(key,"/v1/listings/buy",p,cache)
end
local function run(fn)
    local ok,msg=pcall(fn)
    if not ok then
        log("[Cross] FAIL "..tostring(msg))
        if key~="" then clean(key) end
    end
end

-- 두 주문을 동일 시각으로 예약하고, 각 주문은 독립적인 캐시로 시작한다.
local function race(label,p,q,code,nextTest)
    local results={}
    local start=DateTime.UtcNow.Elapsed
    for i=1,2 do
        local n=i
        _TimerService:SetTimerOnce(function()
            local ok,r=pcall(function() return buy(n==1 and a or b,n==1 and p or q) end)
            results[n]=ok and r or {ok=false,code=tostring(r)}
            if results[1] and results[2] then
                run(function()
                    local winner=results[1].ok and 1 or 2
                    local loser=3-winner
                    log("[Cross] "..label.." success="..tostring(results[winner].ok).." other="..tostring(results[loser].code).." ms="..(DateTime.UtcNow.Elapsed-start))
                    check(results[winner].ok and results[loser].code==code,label)
                    nextTest(loser)
                end)
            end
        end,0.05)
    end
end

local function audit()
    local ctx=v3:Read(key,{})
    local ledger,balances,items,ids={},{},{},{}
    local money,fees,paid,sales,units=0,0,0,0,0
    for _,row in ipairs(ctx.state.ledger) do
        local id=row.playerId
        balances[id]=(balances[id] or 0)+row.delta
        check(row.balance==balances[id] and row.balance>=0,"ledger balance")
        if row.reason=="buy" then ledger[row.listingId]=-row.delta end
    end
    for id,user in pairs(ctx.state.users) do
        check(user.meso==balances[id],"wallet")
        money=money+user.meso
        for _,slot in ipairs(user.items) do
            check(not ids[slot.id],"duplicate")
            ids[slot.id]=id
            items[slot.itemId]=(items[slot.itemId] or 0)+slot.qty
        end
    end
    for _,l in ipairs(ctx.state.listings) do
        check(l.sellerClaimed,"pending seller")
        if l.status=="sold" then
            check(l.buyerClaimed and ledger[l.id]==l.unitPrice*l.qty,"receipt")
            sales=sales+1
            units=units+l.qty
            fees=fees+l.fee
            paid=paid+ledger[l.id]
            if l.item.itemId=="item.1302012" then check(ids[l.item.id]=="a","gear") end
        end
    end
    check(items["item.1302012"]==4 and items["item.1002094"]==4 and items["item.2000005"]==120
        and items["item.2000004"]==200 and items["item.2049100"]==8,"supply")
    check(money+fees==400000000000 and sales==5 and units==27 and paid==54100002200
        and fees==2705000110 and #ctx.state.ledger==14,"totals")
    log("[Cross] PASS sales="..sales.." qty="..units.." paid="..paid.." fees="..fees.." ledger="..#ctx.state.ledger)
end

local function claim(who,request)
    return call(b,who,"claim",{requestId=request,includeInventory=true})
end

local function interrupted(p,after)
    -- A만 준비한 후 중단한다. B는 A의 실행 메모리 접근 없이 저장소만 읽는다.
    local ctx=v3:Read(key,a)
    local e=_AuctionStorage:Command("/v1/listings/buy",p,_AuctionStorage:Now())
    local tx=v3:Plan(ctx,e)
    check(v3:Apply(ctx,tx).ok,"prepare application")
    local pending=v3:Prepare(key,tx)
    check(pending.id,"prepare locks")
    if after then check(v3:Confirm(key,pending),"confirm") end
    local started=DateTime.UtcNow.Elapsed
    local r=buy({},p)
    check(r.ok and (r.replayed==true)==after,"replay")
    check(not v3:Confirm(key,pending),"delayed commit")
    log("[Cross] "..p.requestId.." replay="..tostring(r.replayed==true).." remaining="..r.remaining.." recoveryMs="..(DateTime.UtcNow.Elapsed-started))
end

local function test()
    key=v3:NewMarket()
    check(key~="","create")
    for _,who in ipairs({"s","a","b","w"}) do call(a,who,"enter",{name=who}) end
    local bag=call(a,"s","inventory").items
    local gear=list(bag[1],1,100000000,"gear")
    check(call(b,"b","search",{query={}}).total==1,"initial view")
    check(buy(a,order("a",gear,1,"first")).ok,"first")
    local fresh=call(b,"b","search",{query={}}).total
    local stale=buy(b,order("b",gear,1,"stale"))
    check(fresh==0 and stale.code=="SOLD_OUT","stale purchase")
    log("[Cross] stale visible="..fresh.." response="..stale.code)
    local pot=list(bag[3],20,110,"pot")
    race("same listing",order("a",pot,12,"potA"),order("b",pot,12,"potB"),"NOT_ENOUGH_QTY",function()
        interrupted(order("a",pot,3,"before"),false)
        interrupted(order("b",pot,5,"after"),true)
        local x=list(bag[4],6,9000000000,"x")
        local other=call(b,"b","inventory").items
        local y=call(b,"b","listings/create",{instanceId=other[4].id,qty=6,unitPrice=9000000000,requestId="y"}).listingId
        -- 두 매물의 판매자와 요청 ID가 각각 다른 그룹을 쓰는지 확인한다.
        local buckets={}
        for _,name in ipairs({"us","ub","uw","rwx","rwy"}) do
            local slot=v3:Bucket(name)
            check(not buckets[slot],"unexpected hash collision")
            buckets[slot]=true
        end
        race("same wallet",order("w",x,6,"wx"),order("w",y,6,"wy"),"NOT_ENOUGH_MESO",function(loser)
            call(b,loser==1 and "s" or "b","listings/cancel",{listingId=loser==1 and x or y,requestId="cancel"})
            for _,who in ipairs({"a","b","w","s"}) do claim(who,"claim-"..who) end
            check(claim("s","again").claimed==0,"double settlement")
            audit()
            clean(key)
        end)
    end)
end
_TimerService:SetTimerOnce(function() run(test) end,1)
