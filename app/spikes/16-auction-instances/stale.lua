-- Maker MCP server_main. 하나의 저장소에서 독립된 두 상태를 읽고 두 번째 주문을 의도적으로 늦춘다.
if not Environment:IsMakerPlay() then return end
local v2 = _AuctionSplitStorage
_TimerService:SetTimerOnce(function()
    local key = v2:NewMarket()
    assert(key ~= "")
    local function call(ctx, route, p)
        v2._T.markets[key] = ctx
        local r = v2:Request(key,"/v1/"..route,p)
        assert(r.ok,route.." "..tostring(r.code))
        return r
    end
    local ok,msg = pcall(function()
        local first = v2:Request(key,"/v1/enter",{playerId="seller",name="seller"})
        assert(first.ok)
        local ctx = v2:Context(key)
        for _,id in ipairs({"a","b"}) do call(ctx,"enter",{playerId=id,name=id}) end
        local l = call(ctx,"listings/create",{playerId="seller",instanceId=1,qty=1,unitPrice=100000000,requestId="sell"})
        local a,b = v2:Load(key),v2:Load(key)
        assert(a.locks ~= b.locks and a.state ~= b.state)
        local function purchase(state,who)
            return call(state,"listings/buy",{listingId=l.listingId,playerId=who,requestId=who,qty=1})
        end
        local x = purchase(a,"a")
        local cached = call(b,"search",{playerId="b",query={}}).total
        local y = purchase(b,"b")
        local final = v2:Load(key).state
        local paid = 200000000000-final.users.a.meso-final.users.b.meso
        local ledger = 0
        for _,row in ipairs(final.ledger) do if row.reason == "buy" then ledger=ledger-row.delta end end
        log("[V2race] cached="..cached.." paidA="..x.paid.." paidB="..y.paid.." debits="..paid.." ledger="..ledger.." owner="..final.listings[1].buyerId)
        assert(cached==1 and paid==200000000 and ledger==100000000 and final.listings[1].buyerId=="b")
    end)
    if not ok then log("[V2race] FAIL "..tostring(msg)) end
    v2._T.markets[key]=nil
    local keys={}
    for k,_ in pairs(v2:Rows(key)) do table.insert(keys,k) end
    local rc=v2:Store():BatchDeleteAndWait(keys)
    log("[V2race] cleanup="..rc.." empty="..tostring(next(v2:Rows(key))==nil))
end,1)
