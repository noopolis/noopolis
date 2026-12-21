// GLSL lines for a red-light window door in the facade shader (facade-shader.ts), spliced into its main(): they read
// and write that shader's locals (day, glow, trim, detail, the bay's x and y). Plain strings: no three.js import.

export const redRoomChunk = `  // A red-light room reads deep red and soft from the street: the city's own red, dimmed.
  if(redLit){day=mix(day,lightAccent*vec3(.55,.6,.6),.5);glow=lightAccent*vec3(.6,.75,.75);}`;

export const redTrimChunk = `  // The door's painted frame takes the room's red light after dusk; the neon is the thin tubes inside it (below).
  if(redLit)trim=mix(trim,trim*vec3(.62,.36,.37)+lightAccent*vec3(.08,.08,.08),nightGlow);`;

export const redTubeChunk = `  // Thin neon tubes just inside a red-light door, along its head and both jambs, and in some doors a black-light tube
  // under the head: a few centimetres wide, bright at their core.
  float tube=0.,blackLight=0.;
  if(redLit&&shows){
    float t0=hi-f-.012,side=span(y,lo+f+.06,t0,wy);
    tube=max(span(y,t0-.022,t0,wy)*span(x,-hw+f,hw-f,wx),max(span(x,-hw+f,-hw+f+.02,wx),span(x,hw-f-.02,hw-f,wx))*side);
    if(rand(seed,col,91.)<.35)blackLight=span(y,t0-.06,t0-.04,wy)*span(x,-hw+f+.03,hw-f-.03,wx);
    detail=mix(detail,mix(trim,lightAccent*vec3(1.1,2.2,2.)+vec3(.05),nightGlow),tube*fine);
    detail=mix(detail,mix(trim,vec3(.5,.32,1.05),nightGlow),blackLight*fine);
  }`;
