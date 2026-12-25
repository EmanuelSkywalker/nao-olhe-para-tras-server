import { Room } from "@colyseus/core";
import { Schema, MapSchema, defineTypes } from "@colyseus/schema";

class Player extends Schema {
  constructor(){ super(); this.x=0; this.z=8; this.yaw=0; this.health=100; this.character="lucas"; this.name="Jogador"; this.downed=false; }
}
defineTypes(Player,{x:"number",z:"number",yaw:"number",health:"number",character:"string",name:"string",downed:"boolean"});

class GameState extends Schema {
  constructor(){ super(); this.players=new MapSchema(); this.objects=0; this.power=false; this.key=false;
    this.monsterX=0; this.monsterZ=-14; this.timeLeft=600; this.finished=false; this.victory=false; this.map="mercado-aurora"; this.difficulty="normal"; }
}
defineTypes(GameState,{players:{map:Player},objects:"number",power:"boolean",key:"boolean",
  monsterX:"number",monsterZ:"number",timeLeft:"number",finished:"boolean",victory:"boolean",map:"string",difficulty:"string"});

const clamp=(v,a,b)=>Math.max(a,Math.min(b,v));

export class GameRoom extends Room {
  maxClients=4;
  onCreate(options){
    this.setState(new GameState());
    if(options?.map) this.state.map=String(options.map).slice(0,40);     if(["facil","normal","pesadelo"].includes(options?.difficulty)) this.state.difficulty=options.difficulty;
    this.setSimulationInterval(dt=>this.tick(dt/1000),100);
    this.onMessage("move",(client,data)=>{
      const p=this.state.players.get(client.sessionId); if(!p||p.downed) return;
      const maxStep=0.9;
      p.x=clamp(p.x+clamp(Number(data?.dx)||0,-maxStep,maxStep),-28,28);
      p.z=clamp(p.z+clamp(Number(data?.dz)||0,-maxStep,maxStep),-18,18);
      p.yaw=Number(data?.yaw)||0;
    });
    this.onMessage("collect",(client,data)=>{
      const kind=String(data?.kind||"");
      if(kind==="object"&&this.state.objects<5) this.state.objects++;
      if(kind==="power") this.state.power=true;
      if(kind==="key") this.state.key=true;
      this.broadcast("objective",{objects:this.state.objects,power:this.state.power,key:this.state.key});
    });
    this.onMessage("escape",()=>{
      if(this.state.objects>=5&&this.state.power&&this.state.key){this.state.finished=true;this.state.victory=true;}
    });
    this.onMessage("chat",(client,data)=>{
      const p=this.state.players.get(client.sessionId);
      this.broadcast("chat",{name:p?.name||"Jogador",text:String(data?.text||"").slice(0,160)});
    });
  }
  tick(dt){
    if(this.state.finished) return;
    this.state.timeLeft=Math.max(0,this.state.timeLeft-dt);
    if(this.state.timeLeft<=0){this.state.finished=true;this.state.victory=false;return;}
    let target=null,best=1e9;
    this.state.players.forEach(p=>{ if(p.downed) return;
      const d=Math.hypot(p.x-this.state.monsterX,p.z-this.state.monsterZ);
      if(d<best){best=d;target=p;} });
    if(target){
      const dx=target.x-this.state.monsterX,dz=target.z-this.state.monsterZ;
      const len=Math.hypot(dx,dz)||1; const cfg={facil:[1.6,0.9,12],normal:[2.6,1.4,25],pesadelo:[3.4,1.9,40]}[this.state.difficulty]||[2.6,1.4,25]; const speed=best<10?cfg[0]:cfg[1];
      this.state.monsterX+=dx/len*speed*dt; this.state.monsterZ+=dz/len*speed*dt;
      if(best<1.4){ target.health=Math.max(0,target.health-cfg[2]*dt);
        if(target.health<=0) target.downed=true; }
    }
  }
  onJoin(client,options){
    const p=new Player();
    p.name=String(options?.name||"Jogador").slice(0,24);
    p.character=["lucas","maya","rafael","sofia"].includes(options?.character)?options.character:"lucas";
    p.x=(this.clients.length-1)*2-3;
    this.state.players.set(client.sessionId,p);
  }
  async onLeave(client,consented){
    if(!consented){ try{ await this.allowReconnection(client,30); return; }catch(e){} }
    this.state.players.delete(client.sessionId);
  }
}
