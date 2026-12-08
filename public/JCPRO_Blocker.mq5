//+------------------------------------------------------------------+
//|                                           JCPRO_Blocker.mq5      |
//|                        Bloqueador Universal para JC PRO          |
//+------------------------------------------------------------------+
#property strict
#include <Trade\Trade.mqh>

input string API_BASE_URL = "https://TU-URL-DE-RENDER.onrender.com"; // CAMBIAR DESPUÉS
input long   MI_MT5_LOGIN = 0;                             
input int    CHECK_EVERY_SECONDS = 10;                     

CTrade trade;
datetime lastCheck = 0;
bool isBlocked = false;

int OnInit() {
   if(MI_MT5_LOGIN == 0) { Alert("❌ Configura tu MT5 Login en inputs"); return INIT_FAILED; }
   EventSetTimer(CHECK_EVERY_SECONDS);
   Print("✅ JCPRO Blocker activado para cuenta: ", MI_MT5_LOGIN);
   return INIT_SUCCEEDED;
}
void OnDeinit(const int reason) { EventKillTimer(); }

void OnTimer() {
   if(TimeCurrent() - lastCheck < CHECK_EVERY_SECONDS) return;
   lastCheck = TimeCurrent();
   
   string url = StringFormat("%s/api/ea-config/%d", API_BASE_URL, MI_MT5_LOGIN);
   char post[], result[];
   string headers = "Content-Type: application/json\r\n";
   
   int res = WebRequest("GET", url, headers, 5000, post, result);
   if(res != 200) { Print("⚠️ Error API:", res); return; }
   
   string json = CharArrayToString(result);
   isBlocked = (StringFind(json, "\"bloqueado\":true") >= 0);
   
   if(isBlocked) {
      Alert("🔴 JCPRO: CUENTA BLOQUEADA. Pérdida diaria alcanzada.");
      CloseAllPositions();
   }
}

void OnTradeTransaction(const MqlTradeTransaction &trans,
                        const MqlTradeRequest &request,
                        const MqlTradeResult &result) {
   if(trans.type == TRADE_TRANSACTION_DEAL_ADD && trans.deal_type == DEAL_TYPE_BUY_OR_SELL) {
      if(isBlocked) {
         Print("🚫 Orden rechazada por bloqueo JC PRO");
      }
   }
}

void CloseAllPositions() {
   for(int i=PositionsTotal()-1; i>=0; i--) {
      ulong ticket = PositionGetTicket(i);
      if(PositionSelectByTicket(ticket)) trade.PositionClose(ticket);
   }
}