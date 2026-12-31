// Only one status request at a time. Fast polling is restricted to active linking.
export function adminBotDelay(status){
  if(['connecting','waiting','reconnecting'].includes(status?.state))return 1500;
  return status?.state==='connected'?30000:15000;
}
export function accountBotDelay(status){return status?.connected?60000:30000}

export function createStatusPoller({read,onData,onError,nextDelay,setTimer=setTimeout,clearTimer=clearTimeout}){
  let visible=false,paused=false,stopped=false,inFlight=false,timer=null,revision=0,wake=false,failures=0;
  const active=()=>visible&&!paused&&!stopped;
  function clear(){if(timer!==null){clearTimer(timer);timer=null}}
  function schedule(ms){clear();if(active())timer=setTimer(()=>{timer=null;void poll()},ms)}
  async function poll(){
    if(!active())return;
    if(inFlight){wake=true;return}
    inFlight=true;wake=false;const current=revision;let delay;
    try{
      const data=await read();
      if(current===revision&&active()){failures=0;onData(data);delay=nextDelay(data)}
    }catch(e){
      if(current===revision&&active()){failures++;onError(e);delay=Math.min(60000,15000*2**Math.min(failures-1,2))}
    }finally{
      inFlight=false;
      if(active()){
        if(wake||current!==revision)void poll();
        else schedule(delay??15000);
      }
    }
  }
  function refresh(){clear();if(active())void poll()}
  function invalidate(){revision++;wake=false;clear()}
  return {
    setVisible(value){if(stopped||visible===value)return;visible=value;invalidate();if(active())refresh()},
    pause(){paused=true;invalidate()},
    resume(){if(stopped)return;paused=false;refresh()},
    stop(){stopped=true;invalidate()},
    refresh
  };
}
