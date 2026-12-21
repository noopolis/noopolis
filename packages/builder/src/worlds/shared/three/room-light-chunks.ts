// The light inside a room that looks out (room-light.ts): the daylight comes in through its glazing and falls off
// into the room, its own lamps pool warm light under them, and what neither reaches stays dim. A lamp burns softly by
// day and a little more after dusk; the glazing brings the sky's own light, warm at sunset and dark at night. One short loop
// per indoor pixel over at most ROOM_LIGHTS points, no textures. Needs the sun and daylight uniforms.
import { ROOM_LIGHTS } from "./room-light.ts";

// How far a light reaches, in world units: a lamp's pool, then the daylight off the glazing.
const LAMP_REACH = .9, OIL_REACH = .78, WINDOW_REACH = 2.1;

export const roomLightChunk = `uniform vec4 roomLights[${ROOM_LIGHTS}];
uniform int roomCount;
// The sky's light outside: the sun's colour when it is up, the night's ambient when it is not.
vec3 outdoorLight(){
  return sunShadowParams.x<-0.5 ? daylightGain : sunAmbient+sunColor*clamp(sunDir.y*2.5,0.,1.)*.6;
}
vec3 oilLampPool(vec3 P,vec3 N){
  vec3 pool=vec3(0.), oil=vec3(1.,.62,.26)*1.15;
  for(int i=0;i<${ROOM_LIGHTS};i++){
    if(i>=roomCount) break;
    vec4 L=roomLights[i];
    if(L.w<=1.5) continue;
    vec3 d=L.xyz-P;
    float r2=dot(d,d), r=sqrt(r2);
    vec3 l=d/max(r,1e-3);
    float wrap=clamp(dot(N,l)*.65+.35,0.,1.);
    pool+=oil*wrap/(1.+r2/${(OIL_REACH * OIL_REACH).toFixed(3)});
  }
  return pool*1.15/(1.+1.1*max(pool.r,max(pool.g,pool.b)));
}
vec3 roomLight(vec3 P,vec3 N){
  vec3 outdoor=outdoorLight();
  if(roomCount>0 && roomLights[0].w>1.5){
    float day=clamp(dot(outdoor,vec3(.3,.59,.11))*1.3,0.,1.);
    vec3 winDir=normalize(vec3(sunDir.x,0.,sunDir.z)+vec3(0.,.45,0.));
    float facing=.76+.24*clamp(dot(N,winDir)*.5+.5,0.,1.), sky=.9+.1*N.y;
    vec3 daylight=vec3(1.05,.98,.89)*(.42+.64*day)*facing*sky;
    vec3 nightAmb=vec3(.095,.09,.11)*(.55+.25*clamp(N.y,0.,1.));
    return mix(daylight,nightAmb+oilLampPool(P,N),clamp(nightGlow,0.,1.));
  }
  float lampsOn=mix(.45,.6,clamp(nightGlow,0.,1.));
  vec3 lamp=vec3(1.,.7,.42)*lampsOn*.8, day=outdoor*vec3(1.02,.98,.92)*mix(1.,.2,clamp(nightGlow,0.,1.));
  vec3 sum=vec3(.07,.06,.055)+outdoor*.05, pool=vec3(0.);
  for(int i=0;i<${ROOM_LIGHTS};i++){
    if(i>=roomCount) break;
    vec4 L=roomLights[i];
    vec3 d=L.xyz-P;
    float r2=dot(d,d), r=sqrt(r2);
    vec3 l=d/max(r,1e-3);
    if(L.w>0.){
      float wrap=clamp(dot(N,l)*.65+.35,0.,1.);
      pool+=lamp*wrap/(1.+r2/${(LAMP_REACH * LAMP_REACH).toFixed(3)});
    }else{
      float wrap=clamp(dot(N,l)*.5+.5,0.,1.);
      sum+=day*(-L.w)*wrap*exp(-r/${WINDOW_REACH.toFixed(3)});
    }
  }
  // Daylight rolls off gently; lamp pools roll off hard, so a table top under its pendant never burns white under the
  // night's brighter exposure.
  return sum*1.15/(1.+.3*max(sum.r,max(sum.g,sum.b)))+pool*1.3/(1.+1.2*max(pool.r,max(pool.g,pool.b)));
}
// The view out through the glazing: the city in the light of the hour.
vec3 outlookLight(){
  return outdoorLight()*mix(1.05,.45,clamp(nightGlow,0.,1.))+vec3(.02,.025,.04);
}`;
