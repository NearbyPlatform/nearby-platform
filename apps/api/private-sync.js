// The browser receives only "changed"/"ready" signals. The user's access JWT
// is held in the HttpOnly cookie and sent solely to the approved Supabase host.
// No new secrets, external broker or browser-accessible JWT are introduced.
export function privateSyncStream({url,publishableKey,token,topic,signal,socketFactory=u=>new WebSocket(u),duration=19000}){
  const endpoint=new URL(url);endpoint.protocol=endpoint.protocol==='https:'?'wss:':'ws:';endpoint.pathname='/realtime/v1/websocket';
  endpoint.searchParams.set('apikey',publishableKey);endpoint.searchParams.set('vsn','1.0.0');
  const channel='realtime:'+topic,encoder=new TextEncoder();
  let socket,controller,closed=false,joined=false,expiry,joinTimeout,heartbeat,debounce;
  const close=()=>{
    if(closed)return;closed=true;clearTimeout(expiry);clearTimeout(joinTimeout);clearTimeout(debounce);clearInterval(heartbeat);
    signal?.removeEventListener('abort',close);
    try{socket?.close();}catch{}try{controller?.close();}catch{}
  };
  const emit=(name)=>{if(!closed)try{controller.enqueue(encoder.encode('event: '+name+'\ndata: {}\n\n'));}catch{close();}};
  return new ReadableStream({
    start(c){
      controller=c;if(signal?.aborted){close();return;}signal?.addEventListener('abort',close,{once:true});
      try{socket=socketFactory(endpoint.toString());}catch{close();return;}
      expiry=setTimeout(close,duration);joinTimeout=setTimeout(close,5500);
      socket.addEventListener('open',()=>{
        try{
          socket.send(JSON.stringify({topic:channel,event:'phx_join',payload:{
            config:{broadcast:{ack:false,self:false},presence:{enabled:false},postgres_changes:[],private:true},access_token:token
          },ref:'1',join_ref:'1'}));
        }catch{close();}
      });
      socket.addEventListener('message',event=>{
        // Supabase protocol v1 uses JSON text frames; never relay raw frames.
        if(closed||typeof event.data!=='string'||event.data.length>16384)return;
        let m;try{m=JSON.parse(event.data);}catch{return;}
        if(m.topic!==channel)return;
        if(m.event==='phx_reply'&&m.ref==='1'){
          if(m.payload?.status!=='ok'){close();return;}
          if(!joined){joined=true;clearTimeout(joinTimeout);emit('ready');}
        }else if(m.event==='phx_error'||m.event==='phx_close'){close();}
        else if(joined&&m.event==='broadcast'&&m.payload?.event==='changed'&&!debounce){
          // Coalesce multiple related transactional writes; only a wake.
          debounce=setTimeout(()=>{debounce=null;emit('changed');},180);
        }
      });
      socket.addEventListener('error',close);socket.addEventListener('close',close);
      heartbeat=setInterval(()=>{try{if(joined)socket.send(JSON.stringify({topic:'phoenix',event:'heartbeat',payload:{},ref:'heartbeat'}));}catch{close();}},12000);
    },
    cancel:close
  });
}
