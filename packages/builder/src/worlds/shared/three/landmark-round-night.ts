// Statues, beasts and bronzes by night. A wall is flat: it reads the field of the lamps before its own side, and each
// side of a house has its own uplights. On a round body the side turns with every fold, so both would cut it into hard
// patches. Here the light is read all round the body and falls softly over it.
import { FIELD_HEIGHT, FRONT, SPREAD } from "./lamp-field.ts";

const glsl = (n: number): string => n.toFixed(5);

/** Bronze after dusk, against its paint by day: old bronze is dark and green, and only its highlights are bright. */
export const BRONZE_NIGHT = [.33, .385, .34] as const;

export const roundNightChunk = `
#ifdef NIGHT_LAMPS
bool roundBody(int kind){return kind==VERDIGRIS||kind==STATUE||kind==MARBLE||kind==BRONZE||kind==GOLD;}
bool bronzeBody(int kind){return kind==VERDIGRIS||kind==BRONZE;}
// The lamps round a point, whatever way its surface looks: x what falls on it, y its highlight on metal.
vec2 roundLamps(highp vec3 p,vec3 N,vec3 V){
  vec2 light=vec2(0.);
  for(int i=0;i<4;i++){
    vec2 aside=(i<2?vec2(float(i)*2.-1.,0.):vec2(0.,float(i)*2.-5.))*${glsl(FRONT)};
    vec4 s=lampsNear(p.xz+aside);
    vec3 way=vec3(s.x+aside.x,lightFloor+s.w+${glsl(FIELD_HEIGHT)}-p.y,s.y+aside.y);
    float d2=dot(way.xz,way.xz),over=max(-way.y,0.),wrap=dot(N,way)/sqrt(dot(way,way)+.04)*.5+.5;
    float power=s.z*inversesqrt(1.+d2*${glsl(1 / SPREAD ** 2)})/(1.+dot(way,way)*${glsl(1 / SPREAD ** 2)})*exp(-over*over*.35);
    light+=power*vec2(wrap*wrap,pow(max(dot(N,normalize(V+normalize(way))),0.),24.));
  }
  return light*.25;
}
vec3 roundNight(vec3 lit,vec3 ink,vec3 N,vec3 V,float open,bool metal){
  vec2 lamps=roundLamps(skyWorld,N,V)*5.*open;
  vec3 spill=nightLamp*lamps.x+accentLight(lightAt(skyWorld))+responseLight(skyWorld);
  return nightKnee(nightWall(lit,ink*open)+((ink+.03)*spill+(metal?.3:0.)*nightLamp*lamps.y)*nightGlow);
}
// Uplights stand before a body and to one side.
const vec3 UPLIGHT=vec3(.69,-.38,.615);
float roundFlood(vec3 own,float open){float turn=dot(own,UPLIGHT)*.5+.5;return (.10+.75*turn*turn)*(.3+.7*open);}
#endif`;

/** After the wall's own light: a round body takes the light of the lamps from all sides instead. */
export const roundLitChunk = `
#ifdef NIGHT_LAMPS
  bool rounded=roundBody(kind),metal=bronzeBody(kind);
  if(metal){vec3 dark=mix(vec3(1.),vec3(${BRONZE_NIGHT.map(glsl).join(",")}),nightGlow);ink*=dark;lit*=dark;}
  if(rounded)c=roundNight(lit,ink,N,V,open,metal);
#endif`;

/** Before the floodlights are added: no bays and no beams on a round body, and a highlight on bronze. */
export const roundFloodChunk = `
#ifdef NIGHT_LAMPS
    if(rounded&&kind!=MARBLE)power=floodAt(h)*roundFlood(own,open);
    if(metal)c+=FLOODLIGHT*.16*power*pow(max(dot(N,normalize(V+normalize(mat3(modelMatrix)*UPLIGHT))),0.),20.)*nightGlow;
#endif`;
