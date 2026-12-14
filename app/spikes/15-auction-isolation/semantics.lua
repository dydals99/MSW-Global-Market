-- Maker MCP server_main. 이번 실행에서 만든 임시 키만 사용한다.
if not Environment:IsMakerPlay() then return end
local ds = _DataStorageService:GetGlobalDataStorage("AuctionSemantics")
local id = _UtilLogic:NewGuid()
local a, b = id.."a", id.."b"
local function pair()
    local rc, x = ds:GetAndWait(a)
    local code, y = ds:GetAndWait(b)
    assert(rc==0 and code==0)
    return tostring(x).."/"..tostring(y)
end
_TimerService:SetTimerOnce(function()
    local ok, msg = pcall(function()
        assert(ds:TransactSetAndWait({[a]="100",[b]="10"})==0)
        local rc, pages = ds:BatchGetAndWait({a,b})
        assert(rc==0)
        local carry = {}
        for _,entry in pairs(pages:GetCurrentPageDatas()) do
            local info = entry.KeyInfo
            log("[TxProbe] "..entry.Value.." version length="..#(info.Version or ""))
            carry[info] = info.Key==a and "70" or "7"
        end
        assert(ds:TransactSetAndWait({[a]="80",[b]="8"})==0)
        local cas = ds:UpdateAndWait(a,"100","70")
        log("[TxProbe] stale CAS rc="..cas.." values="..pair())
        local infoRc = ds:TransactSetByInfoAndWait(carry)
        log("[TxProbe] saved KeyInfo rc="..infoRc.." values="..pair())
        local overwrite = ds:TransactSetAndWait({[a]="60",[b]="6"})
        log("[TxProbe] stale transaction rc="..overwrite.." values="..pair())
        local function info(ver,x,y)
            return ds:TransactSetByInfoAndWait({[DataStorageKeyInfo(a,ver,id)]=x,[DataStorageKeyInfo(b,ver,id)]=y})
        end
        for _,v in ipairs({{"v1","100","10"},{"v2","80","8"},{"v1","70","7"}}) do
            local status = info(v[1],v[2],v[3])
            local cr,val=ds:GetByInfoAndWait(DataStorageKeyInfo(a,v[1],id))
            log("[TxProbe] "..v[1].." rc="..status.." current="..pair().." versionRead="..cr.."/"..tostring(val))
        end
        local listRc,rows=ds:GetPagesAndWait(id)
        local n=0
        for _,row in pairs(rows:GetCurrentPageDatas()) do
            n=n+1
            log("[TxProbe] tag row="..row.Value.." version="..tostring(row.KeyInfo.Version))
        end
        log("[TxProbe] tag rc="..listRc.." rows="..n)
        local tooMany = {[a]="bad"}
        for i=1,20 do tooMany[id..tostring(i)]="bad" end
        local attempt,code=pcall(function() return ds:TransactSetAndWait(tooMany) end)
        log("[TxProbe] 21 keys ok="..tostring(attempt).." code="..tostring(code).." values="..pair())
        if attempt and code==0 then
            local keys={}
            for i=1,20 do table.insert(keys,id..tostring(i)) end
            ds:TransactDeleteAndWait(keys)
        end
    end)
    if not ok then log("[TxProbe] error "..tostring(msg)) end
    local cleanup=ds:TransactDeleteAndWait({a,b})
    log("[TxProbe] cleanup="..cleanup)
end,1)
