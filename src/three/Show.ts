import * as THREE from 'three';
import { toy } from './Character';
import type { Shot } from '../components/Verdict';

const clamp = (x:number) => Math.min(1,Math.max(0,x));
const ease = (u:number) => THREE.MathUtils.smootherstep(u,0,1);
const tau = Math.PI*2;

class Coil extends THREE.Curve<THREE.Vector3> {
  constructor(){super();}
  getPoint(t:number,out=new THREE.Vector3()) {
    return out.set(.295*Math.sin(t*tau*4),t,.295*Math.cos(t*tau*4));
  }
}

// The spring, tracking spotlight and impact stars share the same clock as the camera.
export class Show {
  private spot = new THREE.SpotLight('#fff0bc',0,16,.205,.36,1);
  private beam = new THREE.Mesh(new THREE.CylinderGeometry(.18,1.17,6,36,1,true),new THREE.MeshBasicMaterial({
    color:'#fff6c2',transparent:true,depthWrite:false,blending:THREE.AdditiveBlending,opacity:0,side:THREE.DoubleSide
  }));
  private glow = new THREE.Mesh(new THREE.RingGeometry(.78,.815,64),new THREE.MeshBasicMaterial({color:'#ffe248',transparent:true,depthWrite:false}));
  private spring = new THREE.Group();
  private coil = new THREE.Mesh(new THREE.TubeGeometry(new Coil(),112,.048,8,false),toy('#ffc331',{metal:.3,coat:.7}));
  private cap = new THREE.Mesh(new THREE.CylinderGeometry(.52,.54,.13,36),toy('#ff477e'));
  private halo = new THREE.Group();
  private puffs = new THREE.Group();
  private trail = new THREE.Group();
  private center = new THREE.Vector3();
  private look = new THREE.Vector3();
  private dark = 0;
  private active = false;
  age = -1;
  lift = 0;
  subject = '';
  constructor(private scene:THREE.Scene,private sun:THREE.DirectionalLight,private fill:THREE.HemisphereLight, private night:{value:number}) {
    this.glow.rotation.x=-Math.PI/2;
    this.spring.add(this.coil,this.cap);
    const band=new THREE.Mesh(new THREE.TorusGeometry(.49,.045,8,40),toy('#ffdf44'));
    band.rotation.x=Math.PI/2;band.position.y=.055;this.cap.add(band);
    const shape=new THREE.Shape();
    for(let i=0;i<10;i++) {
      const a=Math.PI/2+i*Math.PI/5,r=i%2?.48:1;
      shape[i?'lineTo':'moveTo'](r*Math.cos(a),r*Math.sin(a));
    }
    shape.closePath();
    const star = new THREE.ExtrudeGeometry(shape,{depth:.19,bevelSegments:2,bevelSize:.07,bevelThickness:.08});
    const sphere = new THREE.SphereGeometry(.25,12,10);
    for(let i=0;i<5;i++) {
      const obj=new THREE.Mesh(star,toy('#ffc126',{emissive:.28}));
      const a=i*tau/5;
      obj.position.set(.6*Math.cos(a),.09*Math.sin(2*a),.47*Math.sin(a));
      obj.scale.setScalar(.117);this.halo.add(obj);
    }
    for(let i=0;i<20;i++) this.trail.add(new THREE.Mesh(star,toy(['#ffcf28','#fff','#ff4888'][i%3],{emissive:.42})));
    for(let i=0;i<14;i++) this.puffs.add(new THREE.Mesh(sphere,toy('#fff9fc')));
    for(const obj of [this.beam,this.glow,this.spring,this.halo,this.puffs,this.trail]) {obj.visible=false;scene.add(obj);}
    scene.add(this.spot,this.spot.target);
  }
  update(shot:Shot|undefined,voting:boolean,dt:number,t:number,positions:THREE.Vector3[],subject:THREE.Vector3|undefined,cam:THREE.Vector3,target:THREE.Vector3,frame:THREE.Vector2,tall:boolean,lit?:THREE.Vector3) {
    const age=this.age=shot && shot.start ? (Date.now()-shot.start)/1000 : -1;
    this.subject=shot?.subject??'';
    const reveal=age>=8.05;
    const jump=age-10.72;
    const landed=jump-2.32;
    const light=shot?1-ease((age-8)/.55):voting?.42:0;
    this.dark+=(light-this.dark)*(1-Math.exp(-dt*6));
    const d=this.dark;
    this.night.value=d;
    this.sun.intensity=3.1-2.71*d;
    this.sun.color.setRGB(1,.872-.44*d,.716+.22*d);
    this.scene.environmentIntensity=.34-.29*d;
    this.fill.intensity=.85-.67*d;
    const sweep=positions.length>0 && (!!shot || voting);
    if(sweep) {
      const seq=shot?Math.max(0,age)*1.83:t*.84;
      const idx=Math.floor(seq)%positions.length;
      const p=positions[idx],q=positions[(idx+1)%positions.length];
      this.look.copy(p).lerp(q,ease(((seq%1)-.50)*2));
      if(lit)this.look.copy(lit);
      if(!this.active)this.center.copy(this.look);
      this.center.lerp(this.look,1-Math.exp(-dt*14));
    }
    this.active=sweep;
    const intensity=shot && !reveal?1:voting?.69:0;
    const fade=1-Math.exp(-dt*9);
    this.spot.intensity+=(30*intensity-this.spot.intensity)*fade;
    const show=this.spot.intensity/30;
    this.beam.visible=this.glow.visible=show>.01;
    this.spot.position.copy(this.center);this.spot.position.y+=5.6;this.spot.position.z+=1.9;
    this.spot.target.position.copy(this.center);
    this.beam.position.copy(this.center);this.beam.position.y+=2.86;this.beam.position.z+=.97;
    this.beam.rotation.x=.326;
    this.beam.material.opacity=show*.10;
    this.glow.position.copy(this.center);this.glow.position.y+=.033;
    this.glow.material.opacity=show;
    this.glow.scale.setScalar(1+.045*Math.cos(t*9));
    this.spring.visible=this.puffs.visible=this.halo.visible=this.trail.visible=false;
    this.lift=0;
    if(!shot||!subject) return;
    const caught=shot.caught;
    const push=ease((age-7.97)/.68)*(1-ease((jump+.19)/.84));
    const track=caught?ease((jump+.15)/.48)*(1-ease((jump-1.8)/.54)):0;
    const close=tall?5.65:4.25;
    const height=subject.y+1.03;
    if(push>0){
      cam.lerp(this.look.set(subject.x, height+.55,subject.z+close),push);
      target.lerp(this.look.set(subject.x,height,subject.z),push);
      frame.lerp(new THREE.Vector2(.5,.56),push);
    }
    if(!caught) return;
    const u=clamp(jump/2.32);
    const arc=4*u*(1-u);
    this.lift=arc*5.65;
    if(track>0){
      const midX=subject.x+.7*Math.sin(u*tau);
      const midY=height+this.lift*.93;
      cam.lerp(this.look.set(midX,midY+.7,subject.z+(tall?8.9:6.8)),track);
      target.lerp(this.look.set(midX,midY,subject.z),track);
      frame.lerp(new THREE.Vector2(.5,.46),track);
    }
    if(jump>-.63 && jump<1.26) {
      this.spring.visible=true;
      this.spring.position.copy(subject);
      const h=jump<0?.12-.08*ease((jump+.63)/.6):(.1+1.41*ease(jump/.17))*(1-ease((jump-.17)/.82))+.04;
      this.coil.scale.y=h;this.cap.position.y=h;
      this.spring.scale.setScalar(1-ease((jump-.79)/.4));
    }
    if(jump>0 && landed<.28){
      this.trail.visible=true;
      this.trail.position.copy(subject);
      this.trail.children.forEach((star,i)=>{
        const fade=((jump*1.4+i/20)%1);
        const lag=(jump-.60*fade)/2.32;
        const arc=4*lag*(1-lag);
        star.visible=lag>0&&lag<1;
        const side=i%2?1:-1;
        star.position.set(.7*Math.sin(lag*tau)+side*(.6+.32*Math.sin(9*i)+fade*.82),.75+arc*5.65,-.6*arc-.3);
        star.rotation.z=i+7*jump;
        star.scale.setScalar((.07+.065*Math.abs(Math.sin(i*11)))*Math.sin(Math.PI*fade));
      });
    }
    const puff=jump<1?jump:landed;
    if(puff>=0 && puff<.73){
      this.puffs.visible=true;
      this.puffs.position.copy(subject);
      const v=puff/.73;
      this.puffs.children.forEach((o,i)=>{
        const a=i*tau/14,r=.31+(.72+.32*Math.sin(i*17))*Math.sqrt(v);
        o.position.set(r*Math.cos(a),.12+v*(.32+.25*Math.cos(i*4)),r*Math.sin(a));
        o.scale.setScalar((.85+.36*Math.sin(i*15))*(1-v));
      });
    }
    if(landed>=0){
      this.halo.visible=true;
      this.halo.position.copy(subject);this.halo.position.y+=1.85;
      this.halo.rotation.y=landed*4;
      for(const star of this.halo.children)star.rotation.set(0,-landed*4,landed*3);
    }
  }
  perform(root:THREE.Group) {
    const jump=this.age-10.72,land=jump-2.32;
    const u=clamp(jump/2.32);
    const arc=4*u*(1-u);
    if(jump>=-.72 && jump<0){
      const squeeze=ease((jump+.72)/.68);
      root.scale.set(1+.18*squeeze,1-.36*squeeze,1+.18*squeeze);
      root.position.y+=.08;
    }else if(jump>=0 && land<0) {
      root.position.x+=.7*Math.sin(u*tau);
      root.position.y+=this.lift;
      root.position.z-=.6*arc;
      const spin=ease((u-.15)/.68)*tau;
      root.rotation.z=-spin;
      root.rotation.x=.18*Math.sin(u*4*tau);
      // Rotate about the belly so feet and head trace opposite paths.
      root.position.x-=.86*Math.sin(spin);
      root.position.y+=.86*(1-Math.cos(spin));
    }else if(land>=0){
      const bounce=.55*Math.exp(-land*5.7)*Math.cos(land*21);
      root.scale.set(1+.51*bounce,1-bounce,1+.51*bounce);
    }
  }
}
