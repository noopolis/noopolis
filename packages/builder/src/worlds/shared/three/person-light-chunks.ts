// Daylight on a person drawn with smooth normals. The sky already lights them once (sunShade); what is added here is
// only a soft fill from the viewer's side where the sun does not reach, so skin in full sun does not burn to white, and
// people keep the hue of their own skin and hair in the blue light of open shade, as a camera set for people shows them.
export const personLightChunk = `
vec3 personLight(vec3 c,vec3 ink,vec3 sky,float facing,float sunlit){
  const vec3 LUMA=vec3(.2126,.7152,.0722);
  c+=ink*dot(sky,LUMA)*.42*facing*(1.-sunlit);
  float level=max(dot(c,LUMA)/max(dot(ink,LUMA),.02),.02);
  vec3 hue=c/(max(ink,vec3(.02))*level);
  c=mix(c,ink*level*vec3(1.02,1.,.96),.85*smoothstep(-.06,.08,hue.b-hue.r));
  float top=max(c.r,max(c.g,c.b)),over=max(top-.75,0.);
  return c*(top-over+over*.25/(over+.25))/max(top,.001);
}
`;
