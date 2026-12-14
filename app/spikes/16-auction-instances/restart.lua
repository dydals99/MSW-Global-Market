-- Maker MCP server_main. 1회 실행 후 Play를 재시작하고 출력된 두 시험 시장 키를 아래 배열에 넣어 재실행한다.
if not Environment:IsMakerPlay() then return end
local resume = {}
local v = _AuctionSharedStorage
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

local function call(key,user,path,p)
    p.playerId=user
    local r=v:Execute(key,"/v1/"..path,p,{})
    assert(r.ok,path.." "..tostring(r.code))
    return r
end

local function order(id)
    return {playerId="buyer",requestId="order",listingId=id,qty=1}
end

local function suspend(after)
    local key=v:NewMarket()
    assert(key~="")
    for _,id in ipairs({"seller","buyer"}) do call(key,id,"enter",{name=id}) end
    local bag=call(key,"seller","inventory",{})
    local sold=call(key,"seller","listings/create",{instanceId=bag.items[1].id,unitPrice=100000000,qty=1,requestId="equip"})
    local ctx=v:Read(key,{})
    local event=_AuctionStorage:Command("/v1/listings/buy",order(sold.listingId),_AuctionStorage:Now())
    local tx=v:Plan(ctx,event)
    assert(v:Apply(ctx,tx).ok)
    local pending=v:Prepare(key,tx)
    assert(pending.id)
    if after then assert(v:Confirm(key,pending)) end
    -- 의도적으로 Release를 호출하지 않는다.
    return key
end

local function recover(key,after)
    assert(#key==34 and string.match(key,"^v3%x+$"))
    local bag=call(key,"buyer","inventory",{})
    local records=call(key,"buyer","completed",{}).records
    local active=call(key,"seller","selling",{}).listings
    assert(bag.meso==(after and 99900000000 or 100000000000))
    assert(#records==(after and 1 or 0) and #active==(after and 0 or 1))
    local id=after and records[1].id or active[1].id
    local result=call(key,"buyer","listings/buy",order(id))
    assert((result.replayed==true)==after)
    local buyer=call(key,"buyer","claim",{requestId="get",includeInventory=true})
    local seller=call(key,"seller","claim",{requestId="pay"})
    assert(buyer.inventory.meso==99900000000 and #buyer.inventory.items==6)
    assert(seller.meso==95000000 and #v:Read(key,{}).state.ledger==4)
    log("[Restart] afterCommit="..tostring(after).." pendingSales="..#records.." replay="..tostring(result.replayed==true).." net="..seller.meso)
    clean(key)
end

_TimerService:SetTimerOnce(function()
    if #resume==0 then
        local before=suspend(false)
        local after=suspend(true)
        log("[Restart] keys="..before..","..after)
    else
        recover(resume[1],false)
        recover(resume[2],true)
        log("[Restart] PASS")
    end
end,1)
