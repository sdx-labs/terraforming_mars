export function audioFixture(options={}) {
  const contexts=[],voices=[],pending=[];
  class AudioContext {
    constructor(){if(options.creationFails)throw new Error('audio unavailable');this.state='suspended';this.currentTime=10;this.destination={};this.resumes=0;this.closes=0;contexts.push(this);}
    resume(){
      this.resumes++;
      if(options.resumeFails)return Promise.reject(new Error('audio blocked'));
      if(options.deferResume)return new Promise((resolve,reject)=>pending.push({resolve:()=>{if(this.state!=='closed')this.state='running';resolve();},reject}));
      this.state='running';return Promise.resolve();
    }
    close(){this.state='closed';this.closes++;return Promise.resolve();}
    createOscillator(){
      if(options.playFails)throw new Error('playback unavailable');
      const voice={frequency:{values:[],setValueAtTime(value,time){this.values.push({value,time});}},starts:[],stops:[],connect(){},disconnect(){this.disconnected=true;},start(time){this.starts.push(time);},stop(time){this.stops.push(time);},onended:null};voices.push(voice);return voice;
    }
    createGain(){const values=[],gain={values,setValueAtTime(value,time){values.push({value,time});},linearRampToValueAtTime(value,time){values.push({value,time});}};const node={gain,connect(){},disconnect(){this.disconnected=true;}};voices.at(-1).gainNode=node;return node;}
  }
  return {AudioContext,contexts,voices,pending,options};
}
