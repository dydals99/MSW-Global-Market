-- Maker MCP의 server_main에서만 실행한다. 별도 테스트 DB에 연결한 루프백 API 전용.
if not Environment:IsMakerPlay() then return end
local config = _DataService:GetTable("AuctionConfig")
local address = config:FindRow("key", "url"):GetItem("value")
if address ~= "http://127.0.0.1:18792" or not _HttpService.httpEnabled then
    log("[Storage] isolated API required")
    return
end
local ds = _DataStorageService:GetGlobalDataStorage("AuctionCompareV1")
local run = _UtilLogic:NewGuid()
local keys, ids, buyers = {}, {}, {}
local function check(ok, label)
    if not ok then error("failed " .. label) end
end
local function now() return DateTime.UtcNow.Elapsed end
local function encode(t) return _HttpService:JSONEncode(t) end
local function decode(text) return _HttpService:JSONDecode(text) end
local function post(path, data)
    local reply = _AuctionGateway:Post("/v1/" .. path, data)
    check(reply.ok or reply.code == "NOT_ENOUGH_QTY" or reply.code == "SOLD_OUT", path .. tostring(reply.code))
    return reply
end
local function clean()
    if #keys > 0 then
        local rc = ds:TransactDeleteAndWait(keys)
        log("[Storage] cleanup=" .. rc)
    end
end
local function setup()
    local seller = run .. "s"
    post("enter", {playerId=seller, name="seller"})
    local bag = post("inventory", {playerId=seller})
    local slot = 0
    for _, item in ipairs(bag.items) do
        if item.itemId == "item.2000004" then slot = item.id end
    end
    local state = {tab="consume", qty=20, price=110, spent=0, fee=0, count=0}
    for n=1,8 do
        buyers[n] = run .. "b" .. n
        state["b"..n] = post("enter",{playerId=buyers[n], name="buyer"}).meso
    end
    local values = {}
    for n=1,16 do
        local qty = n == 1 and 20 or 1
        local price = 100 + 10*n
        local record = post("listings/create",{playerId=seller, instanceId=slot, qty=qty,
            requestId=_UtilLogic:NewGuid(), unitPrice=price})
        keys[n] = run .. "_" .. n
        ids[n] = record.listingId
        values[keys[n]] = encode(n == 1 and state or {tab="consume", qty=qty, price=price})
    end
    local code = ds:TransactSetAndWait(values)
    check(code == 0, "initial records")
    -- 같은 스냅샷에서 시작한 두 번째 쓰기는 거절되어야 한다.
    local stale = ds:UpdateAndWait(keys[1], "stale", "invalid")
    check(stale ~= 0, "expected value")
    log("[Storage] registered=16 rejectedStale=" .. stale)
end
local function readDS()
    local code, pages = ds:BatchGetAndWait(keys)
    check(code == 0 and pages.IsLastPage, "read")
    local result = {}
    for _, row in pairs(pages:GetCurrentPageDatas()) do
        local item = decode(row.Value)
        if item.tab=="consume" and item.price>=130 and item.price<=200 and item.qty>0 then
            table.insert(result,item.price)
        end
    end
    table.sort(result)
    return result
end
local function readPG()
    local page = post("search",{query={listingIds=ids,minPrice=130,maxPrice=200,tab="consume",pageSize=16}})
    local result = {}
    for _, item in ipairs(page.listings) do table.insert(result,item.unitPrice) end
    table.sort(result)
    return result
end
local function measure(label, read)
    local times = {}
    for i=0,10 do
        local start = now()
        local result = read()
        local elapsed = now()-start
        check(#result==8, "matches")
        for j=1,8 do check(result[j]==120+10*j,"prices") end
        if i>0 then table.insert(times,elapsed) end
    end
    log("[Storage] " .. label .. " readMs=" .. encode(times))
end
-- 1개 매물과 시험 구매자 8명의 지갑을 하나의 키에 담아 조건부로 갱신한다.
-- 동일 지갑이 여러 매물에 참여하는 경우에는 별도 설계가 필요하다.
local conflicts = 0
local function buyDS(n, qty, request)
    local balance = "b"..n
    for attempt=1,12 do
        local code, previous = ds:GetAndWait(keys[1])
        check(code==0, "get")
        local item = decode(previous)
        if item[request] then return "replay" end
        if item.qty<qty then return "refused" end
        local total = item.price*qty
        check(item[balance]>=total, "funds")
        item[balance] = item[balance]-total
        item.spent = item.spent+total
        item.fee = math.floor(item.spent/20)
        item.qty = item.qty-qty
        item.count = item.count+1
        item[request] = {buyer=n,qty=qty,paid=total}
        local rc = ds:UpdateAndWait(keys[1],previous,encode(item))
        if rc==0 then return "sold" end
        check(rc==2000000, "update "..rc)
        conflicts=conflicts+1
    end
    error("retry limit")
end
local function buyPG(n,qty,request)
    local reply=post("listings/buy",{listingId=ids[1],playerId=buyers[n],qty=qty,requestId=request})
    if reply.replayed then return "replay" end
    return reply.ok and "sold" or "refused"
end
local function race(label,buy,finish)
    local left, sold, refused, failed = 8,0,0,0
    local start=now()
    for i=1,8 do
        local n=i
        _TimerService:SetTimerOnce(function()
            local ok,status=pcall(function() return buy(n,3,_UtilLogic:NewGuid()) end)
            if not ok then failed=failed+1
            elseif status=="sold" then sold=sold+1
            else refused=refused+1 end
            left=left-1
            if left==0 then
                local detail = label=="DS" and " conflicts="..conflicts or ""
                log("[Storage] "..label.." sold="..sold.." refused="..refused.." failed="..failed.." batchMs="..(now()-start)..detail)
                local valid,reason=pcall(function()
                    check(sold==6 and refused==2 and failed==0,"race")
                    local id=_UtilLogic:NewGuid()
                    check(buy(1,2,id)=="sold" and buy(1,2,id)=="replay","retry")
                    finish()
                end)
                if not valid then log("[Storage] "..tostring(reason)) clean() end
            end
        end,0.05)
    end
end
local function validate()
    local rc,raw=ds:GetAndWait(keys[1])
    check(rc==0,"validate")
    local state=decode(raw)
    check(state.count==7 and state.spent==2200 and state.qty==0 and state.fee==110,"DS totals")
    local debits=0
    for n=1,8 do debits=debits+(100000000000-state["b"..n]) end
    check(debits==2200,"DS wallets")
    local receipts=post("completed",{playerId=run.."s"})
    local amount,units,fee=0,0,0
    for _,r in ipairs(receipts.records) do
        amount=amount+r.qty*r.unitPrice
        units=units+r.qty
        fee=fee+r.fee
    end
    check(#receipts.records==7 and amount==2200 and units==20 and fee==110,"PG totals")
    log("[Storage] PASS both units=20 paid=2200 fee=110 receipts=7 replay=1")
    clean()
end
_TimerService:SetTimerOnce(function()
    local ok,reason=pcall(function()
        setup()
        measure("DS",readDS)
        measure("PG",readPG)
        race("DS",buyDS,function() race("PG",buyPG,validate) end)
    end)
    if not ok then log("[Storage] "..tostring(reason)) clean() end
end,0.1)
