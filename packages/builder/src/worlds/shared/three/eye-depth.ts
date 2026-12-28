// A perspective eye's depth, taken from the distance the same product gave. Worked out apart, depth and distance round
// apart, and far from the middle of a map two faces a hand apart (a pane before its frame) then fight each other from
// 25 m on. The camera sets the uniform (AxisCamera.eyeDepth): 0, slope, offset for an eye; 1, 0, 0 leaves a parallel
// view's depth as it is. Every shader that draws the scene from the eye carries both lines, so their depths agree.
export const eyeDepthUniform = "uniform vec3 eyeDepth;";
export const eyeDepth = "gl_Position.z=dot(vec3(gl_Position.zw,1.),eyeDepth);";
