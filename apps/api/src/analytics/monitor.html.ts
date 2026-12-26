export const MONITOR_HTML = `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width,initial-scale=1" />
  <meta name="robots" content="noindex,nofollow" />
  <title>AfricanMarkets · Traffic Monitor</title>
  <style>
    :root{--bg:#0d0c0a;--card:#15130f;--card2:#1d1a14;--b:#2a2620;--bs:#1f1c17;--t1:#f5f0e8;--t2:#b7ad9f;--t3:#7f766a;--gold:#f59e0b;--goldg:rgba(245,158,11,.12);--green:#22c55e;--red:#ef4444}
    *{box-sizing:border-box}body{margin:0;background:var(--bg);color:var(--t1);font:13px/1.45 Inter,system-ui,-apple-system,sans-serif}
    header{position:sticky;top:0;z-index:10;background:rgba(13,12,10,.9);backdrop-filter:blur(8px);border-bottom:1px solid var(--b)}
    .wrap{max-width:1100px;margin:0 auto;padding:0 18px}.bar{height:52px;display:flex;align-items:center;justify-content:space-between;gap:12px}
    .brand{display:flex;align-items:center;gap:8px;font-weight:600}.dot{width:8px;height:8px;border-radius:50%;background:var(--gold)}
    .actions{display:flex;align-items:center;gap:8px}
    button{cursor:pointer;border:1px solid var(--b);background:var(--card2);color:var(--t2);padding:6px 10px;border-radius:8px;font:600 12px inherit}
    button:hover{border-color:var(--gold);color:var(--t1)}button.on{background:var(--goldg);border-color:rgba(245,158,11,.4);color:var(--gold)}
    main{padding:22px 0 40px}.grid{display:grid;gap:12px}.g4{grid-template-columns:repeat(4,minmax(0,1fr))}.g2{grid-template-columns:repeat(2,minmax(0,1fr))}.g3{grid-template-columns:repeat(3,minmax(0,1fr))}
    @media(max-width:860px){.g4,.g3{grid-template-columns:repeat(2,minmax(0,1fr))}}
    @media(max-width:560px){.g4,.g3,.g2{grid-template-columns:1fr}}
    .card{background:var(--card);border:1px solid var(--b);border-radius:14px;padding:16px}
    .k{font-size:11px;text-transform:uppercase;letter-spacing:.08em;color:var(--t3);font-weight:600}
    .v{font-size:24px;font-weight:700;font-variant-numeric:tabular-nums;margin-top:4px}
    .sub{font-size:11px;color:var(--t3);margin-top:3px}.sec{margin-top:16px}
    .row{display:flex;justify-content:space-between;align-items:center;gap:10px;padding:7px 0;border-bottom:1px solid var(--bs);font-size:12px}
    .row:last-child{border-bottom:0}.mono{font-family:ui-monospace,SFMono-Regular,Consolas,monospace;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
    .num{font-variant-numeric:tabular-nums;font-weight:600;color:var(--t1);flex-shrink:0}
    .bars{display:grid;grid-template-columns:repeat(24,minmax(0,1fr));gap:4px;height:110px;align-items:end;margin-top:12px}
    .bcol{display:flex;flex-direction:column;align-items:center;height:100%;justify-content:flex-end;gap:4px}
    .bpair{display:flex;align-items:flex-end;gap:2px;height:86px;width:100%;justify-content:center}
    .b{width:5px;border-radius:2px 2px 0 0;min-height:2px}.b.pv{background:var(--gold)}.b.api{background:var(--green)}.b.z{background:var(--card2)}
    .hr{font-size:10px;color:var(--t3);height:12px}
    .pill{display:inline-flex;align-items:center;gap:6px;padding:2px 7px;border-radius:6px;font-size:10px;font-weight:700;text-transform:uppercase}
    .pill.v{background:var(--goldg);color:var(--gold)}.pill.a{background:var(--card2);color:var(--t2)}
    .sdot{width:7px;height:7px;border-radius:50%;display:inline-block}.ok{background:var(--green)}.bad{background:var(--red)}
    .mini{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:8px;margin-top:10px}
    .mitem{background:var(--card2);padding:8px 10px;border-radius:8px;display:flex;justify-content:space-between;font-size:12px}
    table{width:100%;border-collapse:collapse;font-size:12px}td{padding:7px 10px;border-top:1px solid var(--bs)}
    .gate{max-width:340px;margin:48px auto;text-align:left}.gate input{width:100%;padding:9px 11px;border-radius:8px;border:1px solid var(--b);background:var(--bg);color:var(--t1);margin:10px 0;font:inherit}
    .gate button{width:100%;background:var(--gold);color:#000;border-color:var(--gold)}
    .err{background:rgba(239,68,68,.12);color:var(--red);border:1px solid rgba(239,68,68,.3);padding:12px 14px;border-radius:10px}
  </style>
</head>
<body>
  <header>
    <div class="wrap bar">
      <div class="brand"><span class="dot"></span><span>AfricanMarkets · Traffic Monitor</span><span id="ts" class="sub" style="margin:0 0 0 6px"></span></div>
      <div class="actions">
        <button id="autoBtn" class="on" type="button">Auto 30s: ON</button>
        <button id="refBtn" type="button">Refresh</button>
      </div>
    </div>
  </header>
  <main class="wrap"><div id="app" class="sub">Loading metrics...</div></main>
  <script>
    const app=document.getElementById("app"),tsEl=document.getElementById("ts"),autoBtn=document.getElementById("autoBtn"),refBtn=document.getElementById("refBtn");
    let auto=true,timer=null,key=sessionStorage.getItem("am_monitor_key")||"";
    const esc=s=>String(s??"").replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
    const fmtUp=s=>{const d=Math.floor(s/86400),h=Math.floor((s%86400)/3600),m=Math.floor((s%3600)/60);return d?d+"d "+h+"h":h?h+"h "+m+"m":m+"m "+(s%60)+"s";};
    function renderGate(){
      app.innerHTML='<form id="gf" class="card gate"><div class="k">Protected Endpoint</div><div style="margin-top:6px;font-weight:600">Enter ANALYTICS_KEY</div><input id="ki" type="password" placeholder="ANALYTICS_KEY" autofocus /><button type="submit">Unlock Monitor</button></form>';
      document.getElementById("gf").onsubmit=e=>{e.preventDefault();key=document.getElementById("ki").value.trim();if(!key)return;sessionStorage.setItem("am_monitor_key",key);load();};
    }
    function listCard(title,rows){
      const body=!rows.length?'<div class="sub">No traffic yet.</div>':rows.map(r=>'<div class="row"><span class="mono" title="'+esc(r.key)+'">'+esc(r.key)+'</span><span class="num">'+r.count+'</span></div>').join("");
      return '<div class="card"><div class="k">'+title+'</div><div style="margin-top:6px">'+body+'</div></div>';
    }
    function render(d){
      tsEl.textContent="updated "+d.timestamp.slice(11,19)+" UTC";
      const maxH=Math.max(1,...d.hourly.map(b=>Math.max(b.pageviews,b.apiRequests)));
      const bars=d.hourly.map(b=>{
        const ph=Math.round((b.pageviews/maxH)*100),ah=Math.round((b.apiRequests/maxH)*100),hr=b.hour.slice(11,13);
        return '<div class="bcol" title="'+esc(b.hour)+':00 UTC — '+b.pageviews+' views, '+b.apiRequests+' API ('+b.apiErrors+' err)"><div class="bpair"><div class="b '+(b.pageviews?'pv':'z')+'" style="height:'+Math.max(ph,b.pageviews?6:2)+'%"></div><div class="b '+(b.apiRequests?'api':'z')+'" style="height:'+Math.max(ah,b.apiRequests?6:2)+'%"></div></div><div class="hr">'+(parseInt(hr,10)%4===0?hr:'')+'</div></div>';
      }).join("");
      const exRows=["GSE","NGX","JSE","NSE"].map(ex=>{
        const info=d.exchanges[ex]||{tickers:0,status:"CLOSED"};
        return '<div class="row"><span><span class="sdot '+(info.tickers>0?'ok':'bad')+'"></span> <b>'+ex+'</b> <span class="sub">('+esc(info.status)+')</span></span><span class="num">'+info.tickers+' tickers</span></div>';
      }).join("");
      const rlKeys=Object.keys(d.rate_limits||{});
      const rlHtml=rlKeys.length?'<div class="sub" style="color:var(--gold);margin-top:8px">Active cooldowns: '+rlKeys.map(h=>esc(h)+' ('+Math.ceil(d.rate_limits[h].cooldownRemainingMs/1000)+'s)').join(", ")+'</div>':"";
      const evRows=!d.recent_events.length?'<tr><td class="sub">Waiting for traffic...</td></tr>':d.recent_events.map(e=>'<tr><td class="sub" style="white-space:nowrap">'+esc(e.ts.slice(11,19))+' UTC</td><td><span class="pill '+(e.type==="pageview"?"v":"a")+'">'+esc(e.type==="pageview"?"VIEW":(e.method||"API"))+'</span></td><td class="mono">'+esc(e.path)+'</td><td class="num" style="text-align:right;white-space:nowrap">'+esc(e.type==="api"?(e.status+" · "+e.durationMs+"ms"):(e.referrer||"Direct"))+'</td></tr>').join("");
      app.innerHTML=
        '<div class="grid g4">'+
          '<div class="card"><div class="k">Pageviews</div><div class="v">'+d.totals.pageviews.toLocaleString()+'</div><div class="sub">since server boot</div></div>'+
          '<div class="card"><div class="k">Unique Visitors</div><div class="v">'+d.totals.unique_visitors_today.toLocaleString()+'</div><div class="sub">'+d.totals.unique_visitors_since_boot.toLocaleString()+' total</div></div>'+
          '<div class="card"><div class="k">API Requests</div><div class="v">'+d.totals.api_requests.toLocaleString()+'</div><div class="sub">'+d.totals.error_rate_pct+'% error rate</div></div>'+
          '<div class="card"><div class="k">Avg Latency</div><div class="v">'+d.totals.avg_latency_ms+' ms</div><div class="sub">up '+fmtUp(d.uptime_seconds)+' · '+d.memory_mb+' MB</div></div>'+
        '</div>'+
        '<div class="card sec"><div style="display:flex;justify-content:space-between;align-items:center"><div class="k">Last 24 Hours (UTC)</div><div class="sub"><span style="color:var(--gold)">■</span> Pageviews &nbsp; <span style="color:var(--green)">■</span> API Hits</div></div><div class="bars">'+bars+'</div></div>'+
        '<div class="grid g2 sec">'+
          '<div class="card"><div class="k">Exchange Data Health</div><div style="margin-top:6px">'+exRows+'</div><div class="row" style="border:0"><span class="sub">Cached histories: '+d.exchanges.cached_histories+'</span><span class="sub">Profiles: '+d.exchanges.cached_profiles+'</span></div></div>'+
          '<div class="card"><div class="k">Upstream &amp; Rate-Limit Health</div><div class="mini">'+
            '<div class="mitem"><span class="sub">Proxy OK</span><b>'+d.scraper.proxySuccess+'</b></div>'+
            '<div class="mitem"><span class="sub">Proxy Fail</span><b>'+d.scraper.proxyFailed+'</b></div>'+
            '<div class="mitem"><span class="sub">Direct OK</span><b>'+d.scraper.directSuccess+'</b></div>'+
            '<div class="mitem"><span class="sub">Direct Fail</span><b>'+d.scraper.directFailed+'</b></div>'+
            '<div class="mitem"><span class="sub">429 Throttles</span><b>'+d.scraper.rateLimited429+'</b></div>'+
            '<div class="mitem"><span class="sub">Deduped Calls</span><b>'+d.scraper.deduplicatedHits+'</b></div>'+
          '</div>'+rlHtml+'</div>'+
        '</div>'+
        '<div class="grid g3 sec">'+listCard("Top Pages",d.top_pages)+listCard("Top API Endpoints",d.top_endpoints)+listCard("Top Referrers",d.top_referrers)+'</div>'+
        '<div class="card sec" style="padding:0;overflow:hidden"><div style="padding:12px 16px"><div class="k">Recent Activity</div></div><div style="overflow-x:auto"><table><tbody>'+evRows+'</tbody></table></div></div>';
    }
    async function load(){
      try{
        const headers=key?{"x-analytics-key":key}:{};
        const r=await fetch("/api/v1/analytics/stats",{cache:"no-store",headers});
        if(r.status===401){renderGate();return;}
        if(!r.ok)throw new Error("HTTP "+r.status);
        render(await r.json());
      }catch(e){app.innerHTML='<div class="err">Failed to load stats: '+esc(e.message)+'</div>';}
    }
    function syncTimer(){if(timer)clearInterval(timer);if(auto)timer=setInterval(load,30000);}
    autoBtn.onclick=()=>{auto=!auto;autoBtn.className=auto?"on":"";autoBtn.textContent="Auto 30s: "+(auto?"ON":"OFF");syncTimer();};
    refBtn.onclick=load;
    load();syncTimer();
  </script>
</body>
</html>`;
