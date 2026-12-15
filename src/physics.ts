export interface DriverInput { throttle:number; brake:number; steer:number; handbrake:boolean; }
export interface VehicleState { x:number; z:number; yaw:number; speed:number; lateralSpeed:number; yawRate:number; gear:number; }
const clamp=(v:number,a:number,b:number)=>Math.max(a,Math.min(b,v));
const smooth=(a:number,b:number,k:number,dt:number)=>a+(b-a)*(1-Math.exp(-k*dt));
/** Real-time single-track dynamics with front/rear slip, saturating tyre forces, yaw inertia, gearing and aero. */
export class VehiclePhysics {
 readonly state:VehicleState={x:0,z:0,yaw:0,speed:0,lateralSpeed:0,yawRate:0,gear:1};
 private steerAngle=0; private rpm=4500;
 private readonly mass=800;
 private readonly iz=1250;
 private readonly wheelbase=3.6;
 private readonly lf=1.62;
 private readonly lr=1.98;
 private readonly gravity=9.81;
 private readonly mu=1.72;
 private readonly area=1.55;
 private readonly airDensity=1.225;
 private readonly cd=.92;
 private readonly cornerFront=92000;
 private readonly cornerRear=98000;
 private readonly ratios=[3.05,2.35,1.82,1.48,1.24,1.06,.92,.82];
 reset(x:number,z:number,yaw:number){Object.assign(this.state,{x,z,yaw,speed:0,lateralSpeed:0,yawRate:0,gear:1});this.steerAngle=0;this.rpm=4500;}
 step(input:DriverInput,dt:number){
  const s=this.state,vx=s.speed,vy=s.lateralSpeed;
  const steerLimit=.48/(1+Math.max(0,Math.abs(vx)-12)*.035);
  this.steerAngle=smooth(this.steerAngle,input.steer*steerLimit,8,dt);
  const wheelRpm=Math.abs(vx)*60/(2*Math.PI*.33),ratio=this.ratios[s.gear-1]??this.ratios[7];
  this.rpm=clamp(Math.max(4500,wheelRpm*ratio*3.3),4500,15000);
  if(this.rpm>14300&&s.gear<8)s.gear++;else if(this.rpm<6500&&s.gear>1)s.gear--;
  const currentRatio=this.ratios[s.gear-1],curve=clamp(1-Math.pow((this.rpm-10500)/6500,2),.42,1);
  const drive=input.throttle*14500*curve*currentRatio/3.05;
  const downforce=.5*this.airDensity*this.area*3.2*vx*vx,totalLoad=this.mass*this.gravity+downforce;
  const frontLoad=totalLoad*this.lr/this.wheelbase,rearLoad=totalLoad*this.lf/this.wheelbase;
  const rearMu=input.handbrake ? 0.38 : this.mu,drag=.5*this.airDensity*this.cd*2*vx*Math.abs(vx);
  let fx=drive-drag;
  if(input.brake>0){if(vx>.4)fx-=input.brake*Math.min(26000,this.mass*1.65*this.gravity);else if(vx<-.4)fx+=input.brake*Math.min(18000,this.mass*1.3*this.gravity);else if(!input.throttle)fx-=input.brake*6000*Math.sign(vx||1);}
  if(input.handbrake&&Math.abs(vx)>1)fx-=Math.sign(vx)*Math.min(9000,Math.abs(vx)*1800);
  const safeVx=Math.max(4,Math.abs(vx));
  const alphaF=Math.atan2(vy+this.lf*s.yawRate,safeVx)-this.steerAngle,alphaR=Math.atan2(vy-this.lr*s.yawRate,safeVx);
  const fyF=clamp(-this.cornerFront*alphaF,-this.mu*frontLoad*.58,this.mu*frontLoad*.58);
  const fyR=clamp(-this.cornerRear*alphaR,-rearMu*rearLoad*.58,rearMu*rearLoad*.58);
  const ax=(fx-fyF*Math.sin(this.steerAngle)+this.mass*vy*s.yawRate)/this.mass;
  const ay=(fyF*Math.cos(this.steerAngle)+fyR-this.mass*vx*s.yawRate)/this.mass;
  const yawAcc=(this.lf*fyF*Math.cos(this.steerAngle)-this.lr*fyR)/this.iz;
  s.speed=clamp(vx+ax*dt,-12,100);s.lateralSpeed=clamp(vy+ay*dt,-35,35);s.yawRate=clamp(s.yawRate+yawAcc*dt,-3.5,3.5);
  if(Math.abs(s.speed)<.08&&!input.throttle){s.speed=0;s.lateralSpeed*=.85;s.yawRate*=.8;}
  // Three.js vehicle forward is local +Z: yaw=0 must travel along world +Z.
  // Keep the physics transform aligned with the camera and spawn-marker convention.
  s.yaw+=s.yawRate*dt;const c=Math.cos(s.yaw),sn=Math.sin(s.yaw);
  s.x+=(s.speed*sn+s.lateralSpeed*c)*dt;
  s.z+=(s.speed*c-s.lateralSpeed*sn)*dt;
 }
}