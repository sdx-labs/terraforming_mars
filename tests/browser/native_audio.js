// Test-only observation of real Web Audio objects. No fake clock, audio context,
// oscillator, gain envelope or autoplay permission is supplied to the client.
(() => {
  const NativeAudioContext=window.AudioContext,contexts=[],voices=[],gains=new WeakMap();
  const probe={contexts,voices,report:()=>({
    contexts:contexts.map(({node,resumes,closes,createdWithUserActivation})=>({native:node instanceof NativeAudioContext,state:node.state,sampleRate:node.sampleRate,resumes,closes,createdWithUserActivation})),
    voices:voices.map(({node,gain,...voice})=>({...voice,native:node instanceof OscillatorNode,gain:gain?{native:gain.node instanceof GainNode,destination:gain.destination,disconnects:gain.disconnects,samples:gain.samples}:null})),
  })};
  window.__marsAudioProbe=probe;
  window.AudioContext=new Proxy(NativeAudioContext,{construct(target,args){
    const node=Reflect.construct(target,args),context={node,resumes:0,closes:0,createdWithUserActivation:navigator.userActivation.isActive};contexts.push(context);
    for(const [method,key] of [['resume','resumes'],['close','closes']]){
      const original=node[method].bind(node);node[method]=(...args)=>{context[key]++;return original(...args);};
    }
    const makeGain=node.createGain.bind(node),makeOscillator=node.createOscillator.bind(node);
    node.createGain=(...args)=>{
      const gain=makeGain(...args),analyser=node.createAnalyser();analyser.fftSize=2048;analyser.smoothingTimeConstant=0;
      const record={node:gain,destination:false,disconnects:0,samples:[],timer:null};gains.set(gain,record);
      const pcm=new Float32Array(analyser.fftSize),spectrum=new Float32Array(analyser.frequencyBinCount);
      const sample=()=>{
        analyser.getFloatTimeDomainData(pcm);analyser.getFloatFrequencyData(spectrum);
        let peak=0,power=0,bin=1;
        for(const value of pcm){peak=Math.max(peak,Math.abs(value));power+=value*value;}
        for(let i=2;i<spectrum.length;i++)if(spectrum[i]>spectrum[bin])bin=i;
        record.samples.push({time:node.currentTime,peak,rms:Math.sqrt(power/pcm.length),frequency:bin*node.sampleRate/analyser.fftSize});
      };
      // A side analyser reads the actual gain output; the original speaker route remains intact.
      const connect=gain.connect.bind(gain),disconnect=gain.disconnect.bind(gain);connect(analyser);
      gain.connect=(target,...args)=>{if(target===node.destination)record.destination=true;return connect(target,...args);};
      gain.disconnect=(...args)=>{record.disconnects++;sample();clearInterval(record.timer);return disconnect(...args);};
      record.timer=setInterval(sample,10);return gain;
    };
    node.createOscillator=(...args)=>{
      const oscillator=makeOscillator(...args),record={node:oscillator,context:contexts.length-1,starts:[],stops:[],ended:false,disconnects:0,gain:null};voices.push(record);
      const connect=oscillator.connect.bind(oscillator),disconnect=oscillator.disconnect.bind(oscillator),start=oscillator.start.bind(oscillator),stop=oscillator.stop.bind(oscillator);
      oscillator.connect=(target,...args)=>{record.gain=gains.get(target)??record.gain;return connect(target,...args);};
      oscillator.disconnect=(...args)=>{record.disconnects++;return disconnect(...args);};
      oscillator.start=(...args)=>{record.starts.push(args[0]??node.currentTime);return start(...args);};
      oscillator.stop=(...args)=>{record.stops.push(args[0]??node.currentTime);return stop(...args);};
      oscillator.addEventListener('ended',()=>{record.ended=true;record.endedAt=node.currentTime;});return oscillator;
    };
    return node;
  }});
})();
