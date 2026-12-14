-- Maker server_main 전용. --parity로 준비한 별도 서버 및 실행마다 새로 만든 시장만 사용한다.
if not Environment:IsMakerPlay() or not _HttpService.httpEnabled then return end
local config = _DataService:GetTable("AuctionConfig")
if config:FindRow("key","url"):GetItem("value") ~= "http://127.0.0.1:18792" then return end
local gateway = _AuctionGateway
local storage = _AuctionStorage
local split = false
if gateway.storageKey ~= "" then return end
local key = ""
local mode = "PG"
local done = false
local function check(value, label)
    if not value then error(label) end
end

local function cleanSplit()
    local keys = {}
    for k,_ in pairs(storage:Rows(key)) do
        check(string.sub(k,1,#key) == key,"isolated key")
        table.insert(keys,k)
    end
    local ds = storage:Store()
    local code = 0
    for first=1,#keys,100 do
        local part = {}
        for i=first,math.min(first+99,#keys) do table.insert(part,keys[i]) end
        code = ds:BatchDeleteAndWait(part)
        check(code==0,"cleanup batch")
    end
    local remaining = storage:Rows(key)
    log("[Parity] cleanup=" .. code .. " keys=" .. #keys)
    check(code == 0 and next(remaining)==nil,"cleanup")
    if storage._T.markets then storage._T.markets[key]=nil end
end

local function clean()
    if done then return end
    done = true
    gateway.storageKey = ""
    if key ~= "" then
        if split then return cleanSplit() end
        local ds = storage:Store()
        local rc, raw = ds:GetAndWait(key)
        check(rc == 0 and raw, "cleanup read")
        local keys = {key}
        for _, page in ipairs(storage:ReadPages(raw)) do
            if page.previous then table.insert(keys, page.previous) end
        end
        local code = ds:TransactDeleteAndWait(keys)
        log("[Parity] cleanup=" .. code .. " pages=" .. #keys)
        check(code == 0, "cleanup")
        storage._T.archive = nil
        storage._T.view = nil
    end
end

local function run(fn)
    local ok, msg = pcall(fn)
    if not ok then
        log("[Parity] FAIL " .. mode .. " " .. tostring(msg))
        clean()
    end
end

local function call(who, route, input, expected)
    local body = input or {}
    body.playerId = who
    body.requestId = body.requestId or _UtilLogic:NewGuid()
    local r = gateway:Post("/v1/" .. route,body)
    if expected then
        check(not r.ok and r.code == expected,route .. " expected " .. expected .. " got " .. tostring(r.code))
    else
        check(r.ok,route .. " " .. tostring(r.code))
    end
    return r
end

local function enter(who)
    check(call(who,"enter",{name=who}).created,"fresh account " .. who)
    return call(who,"inventory")
end

local function list(who,slot,count,price)
    return call(who,"listings/create",{instanceId=slot.id,qty=count,unitPrice=price,includeInventory=true})
end

local function order(who,id,count,expected)
    return call(who,"listings/buy",{listingId=id,qty=count},expected)
end

local function claim(who)
    return call(who,"claim",{includeInventory=true})
end

local function expire()
    local bag = enter("expiry")
    local id = list("expiry",bag.items[3],12,120).listingId
    -- 두 시험 시장에서 이 매물 하나만 7일이 지난 상태로 만든다.
    if mode == "PG" then
        call("expiry","test/expire")
    elseif split then
        local ds = storage:Store()
        local info = DataStorageKeyInfo(key.."l"..id,"",key)
        local rc, raw = ds:GetAndWait(info.Key)
        check(rc==0,"expiry read")
        local l = _HttpService:JSONDecode(raw)
        check(l.sellerId=="expiry","expiry target")
        l.expiresAt = l.expiresAt - 604801
        check(ds:SetByInfoAndWait(info,_HttpService:JSONEncode(l))==0,"expiry clock")
        storage._T.markets[key]=nil
    else
        local ds = storage:Store()
        local rc, raw = ds:GetAndWait(key)
        check(rc == 0,"expiry read")
        local page = _HttpService:JSONDecode(raw)
        local e = page.events[#page.events]
        check(e.playerId == "expiry" and e.op == "create","expiry target")
        e.at = e.at - 604801
        page.revision = _UtilLogic:NewGuid()
        check(ds:UpdateAndWait(key,raw,_HttpService:JSONEncode(page)) == 0,"expiry clock")
    end
    order("b",id,1,"SOLD_OUT")
    local records = call("expiry","completed").records
    check(#records == 1 and records[1].status == "expired","expiry record")
    check(claim("expiry").inventory.items[3].qty == 30,"expiry return")
end

local function common()
    local bag = enter("s")
    enter("b")
    enter("c")
    check(not call("s","enter",{name="s"}).created,"repeat login")
    local sword, potion = bag.items[1], bag.items[3]
    call("s","listings/create",{instanceId=sword.id,qty=2,unitPrice=100},"BAD_QTY")
    call("s","listings/create",{instanceId=potion.id,qty=31,unitPrice=100},"NOT_ENOUGH_QTY")
    local one = list("s",sword,1,4100).listingId
    local posted = list("s",potion,20,100000)
    local id = posted.listingId
    check(posted.inventory.items[2].qty == 10 and #posted.listings == 2,"bag after listing")
    local q = {name="RED KATANA",exact=true,tab="weapon",job="warrior",type="oneHandedSword",
        grade=0,addGrade=0,minLevel=70,maxLevel=70,stats={{name="attack",min=83}},statAnd=true}
    local matched = call("b","search",{query=q})
    check(matched.total == 1 and matched.listings[1].id == one,"catalog")
    q.stats[1].min = 84
    check(call("b","search",{query=q}).total == 0,"stat rejection")
    call("b","wishlist/set",{listingId=id,on=true})
    local wishes = call("b","wishlist",{page=1,pageSize=6})
    check(wishes.total == 1 and wishes.listings[1].qty == 20,"wishlist")
    check(#call("b","wishlist/set",{listingId=id,on=false}).listingIds == 0,"remove wish")
    order("s",id,1,"OWN_LISTING")
    order("b",id,21,"NOT_ENOUGH_QTY")
    local retry = {listingId=id,qty=5}
    -- 버린 응답의 요청 ID로 재시도한다. MSW 메모리 캐시도 비운다.
    call("b","listings/buy",retry)
    if split and mode=="DS" then storage._T.markets[key]=nil end
    storage._T.archive = nil
    storage._T.view = nil
    local again = call("b","listings/buy",retry)
    check(again.replayed and again.paid == 500000 and again.remaining == 15,"retry")
    call("c","listings/buy",retry,"BAD_REQUEST")
    order("c",id,3)
    local live = call("s","selling",{includeInventory=true})
    check(#live.listings == 2 and live.listings[1].qty == 12,"remaining")
    call("s","listings/cancel",{listingId=id})
    order("b",one,1)
    local seller = claim("s")
    check(seller.meso == 763895 and seller.inventory.items[2].qty == 22,"settlement")
    local buyer = claim("b").inventory
    check(buyer.meso == 99999495900 and #buyer.items == 6 and buyer.items[1].id == sword.id,"ownership")
    check(buyer.items[4].qty == 35 and claim("c").inventory.items[3].qty == 33,"merge")
    call("b","claim",{listingId=again.receiptId},"NOTHING_TO_CLAIM")
    check(#call("s","completed").records == 4,"history")
    expire()
    log("[Parity] " .. mode .. " catalog+wish+claim+replay+expiry PASS seller=22 net=763895")
end

local function race(label,n,request,finish)
    local left, sold, refused, errors = n,0,0,0
    local start = DateTime.UtcNow.Elapsed
    for i=1,n do
        local index = i
        _TimerService:SetTimerOnce(function()
            local ok, result = pcall(function() return request(index) end)
            if not ok then
                errors = errors+1
                log("[Parity] worker "..tostring(result))
            elseif result then sold=sold+1
            else refused=refused+1 end
            left = left-1
            if left == 0 then
                local elapsed = DateTime.UtcNow.Elapsed - start
                log("[Parity] "..mode.." "..label.." batchMs="..elapsed.." sold="..sold.." refused="..refused.." errors="..errors)
                run(function()
                    check(errors == 0,"concurrent requests")
                    finish(sold,refused)
                end)
            end
        end,0.05)
    end
end

local function concurrent(who,id,qty,code)
    local r = gateway:Post("/v1/listings/buy",{playerId=who,listingId=id,qty=qty,requestId=_UtilLogic:NewGuid()})
    check(r.ok or r.code == code, "race "..tostring(r.code))
    return r.ok
end

local function independent(finish)
    local sellers={"expiry","s"}
    local buyers={"b","c"}
    local listings={}
    local balances={}
    for i=1,2 do
        local bag=call(sellers[i],"inventory")
        for _,item in ipairs(bag.items) do
            if item.itemId=="item.2000004" then listings[i]=list(sellers[i],item,1,110).listingId end
        end
        balances[i]=call(buyers[i],"inventory").meso
    end
    log("[Parity] "..mode.." independent start")
    race("independent",2,function(i)
        return order(buyers[i],listings[i],1).paid==110
    end,function(sold,refused)
        check(sold==2 and refused==0,"independent")
        for i=1,2 do
            local bag=claim(buyers[i]).inventory
            check(bag.meso==balances[i]-110,"independent debit")
            check(claim(sellers[i]).meso==105,"independent proceeds")
        end
        finish()
    end)
end

local function market(finish)
    local seller = enter("market")
    local wallet = "shared"
    enter(wallet)
    local targets = {}
    for i=1,2 do targets[i] = list("market",seller.items[4],6,9000000000).listingId end
    local id = list("market",seller.items[3],20,110).listingId
    for i=1,8 do
        enter("r"..i)
        list("market",seller.items[3],1,120+10*i)
    end
    local q = {tab="consume",name="Power Elixir",minPrice=130,maxPrice=200,pageSize=6,page=1}
    if split and mode=="DS" then
        storage._T.markets[key]=nil
        local before=DateTime.UtcNow.Elapsed
        local restored=call("b","search",{query=q})
        check(restored.total==8 and #restored.listings==6,"restore and search")
        log("[Parity] V2 restoreAndSearchMs="..(DateTime.UtcNow.Elapsed-before))
    end
    local times = {}
    for i=0,10 do
        local start = DateTime.UtcNow.Elapsed
        local page = call("b","search",{query=q})
        local elapsed = DateTime.UtcNow.Elapsed-start
        check(page.total == 8 and #page.listings == 6 and page.listings[1].unitPrice == 200,"search")
        if i>0 then table.insert(times,elapsed) end
    end
    log("[Parity] "..mode.." readMs=".._HttpService:JSONEncode(times))
    q.page=2
    check(#call("b","search",{query=q}).listings == 2,"second page")
    race("shared",2,function(i)
        return concurrent(wallet,targets[i],6,"NOT_ENOUGH_MESO")
    end,function(sold,refused)
        check(sold==1 and refused==1,"shared wallet")
        local bag = claim(wallet).inventory
        check(bag.meso==46000000000 and bag.items[4].qty==56,"wallet inventory")
        race("stock",8,function(i)
            return concurrent("r"..i,id,3,"NOT_ENOUGH_QTY")
        end,function(count,failed)
            check(count==6 and failed==2,"stock result")
            local last={listingId=id,qty=2,requestId="parity-final"}
            call("r1","listings/buy",last)
            storage._T.archive=nil
            storage._T.view=nil
            if split and mode=="DS" then storage._T.markets[key]=nil end
            check(call("r1","listings/buy",last).replayed,"final retry")
            local units=0
            for i=1,8 do units=units+claim("r"..i).inventory.items[3].qty-30 end
            check(units==20,"buyer totals")
            local sellerNet = claim("market").meso
            check(sellerNet==51300002090,"seller net")
            check(#call("market","completed").records==8,"market sales")
            finish()
        end)
    end)
end

local function verifyLedger()
    storage._T.archive=nil
    storage._T.view=nil
    local state=nil
    if split then
        state=storage:Load(key).state
    else
        local rc,raw=storage:Store():GetAndWait(key)
        check(rc==0,"restart")
        local pages=storage:ReadPages(raw)
        check(#pages>1,"archived pages")
        state=storage:Restore(pages,storage:Now())
    end
    local balances={}
    for _,entry in ipairs(state.ledger) do
        local id=entry.playerId
        balances[id]=(balances[id] or 0)+entry.delta
        check(balances[id]==entry.balance and entry.balance>=0,"ledger balance")
    end
    local users, money, sales, units, paid, fees = 0,0,0,0,0,0
    local items, seen = {},{}
    local function countItem(item)
        check(not seen[item.id],"duplicate ownership")
        seen[item.id]=true
        items[item.itemId]=(items[item.itemId] or 0)+item.qty
    end
    for id,user in pairs(state.users) do
        check(user.meso==balances[id],"wallet")
        users=users+1
        money=money+user.meso
        for _,item in ipairs(user.items) do countItem(item) end
    end
    for _,l in ipairs(state.listings) do
        if l.status=="active" then countItem(l.item)
        elseif l.status=="sold" then
            check(l.buyerClaimed and l.sellerClaimed,"unclaimed")
            sales=sales+1
            units=units+l.qty
            paid=paid+l.qty*l.unitPrice
            fees=fees+l.fee
        else check(l.sellerClaimed,"return") end
    end
    for id,qty in pairs({["item.1302012"]=1,["item.1002094"]=1,["item.2000005"]=30,
        ["item.2000004"]=50,["item.2049100"]=2}) do
        check(items[id]==qty*users,"supply "..id)
    end
    check(money+fees==users*100000000000,"money conservation")
    check(sales==13 and units==37 and paid==54000806520 and fees==2700040325 and #state.ledger==40,"totals")
    log("[Parity] DS sales="..sales.." units="..units.." paid="..paid.." fee="..fees.." ledger="..#state.ledger)
end

local function test(which, finish)
    mode=which
    if mode=="DS" then
        key=storage:NewMarket()
        check(key~="","initialize")
        gateway.storageKey=key
    else
        gateway.storageKey=""
    end
    common()
    market(function() independent(finish) end)
end

local function replayAfterRestart(which)
    mode=which
    gateway.storageKey=mode=="DS" and key or ""
    local id=nil
    for _,entry in ipairs(call("market","completed").records) do
        if entry.qty==2 and entry.unitPrice==110 then id=entry.id end
    end
    check(id~=nil,"missing last sale")
    local before=call("r1","inventory")
    local replay=call("r1","listings/buy",{listingId=id,qty=2,requestId="parity-final"})
    check(replay.replayed and replay.paid==220 and replay.remaining==0,"restart replay")
    local after=call("r1","inventory")
    check(before.meso==after.meso and before.items[3].qty==after.items[3].qty,"second debit")
    check(claim("market").claimed==0,"duplicate proceeds")
    log("[Parity] "..mode.." restart PASS repeated=1 additionalDebit=0")
end

_TimerService:SetTimerOnce(function()
    run(function()
        local mark=call("s","test/checkpoint")
        split=mark.split
        if split then
            storage=_AuctionSplitStorage
            log("[Parity] V2")
        end
        if mark.marketKey=="" then
            local first=mark.dsFirst and "DS" or "PG"
            local second=mark.dsFirst and "PG" or "DS"
            test(first,function()
                test(second,function()
                    gateway.storageKey=""
                    call("s","test/checkpoint",{marketKey=key})
                    log("[Parity] CHECKPOINT stop and play, then run the same script")
                end)
            end)
        else
            key=mark.marketKey
            replayAfterRestart("PG")
            replayAfterRestart("DS")
            verifyLedger()
            clean()
            call("s","test/finish")
            log("[Parity] PASS")
        end
    end)
end,1)
