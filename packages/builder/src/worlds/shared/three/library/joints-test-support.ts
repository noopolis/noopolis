// The joints of the bodies a scene can pose, for the tests of the scenes that pose them.
import { loadPeopleFile } from "./files-node.ts";
import { readJoints } from "./puppet.ts";

export const jointsAtRest = async (): ReturnType<typeof readJoints> => readJoints((await loadPeopleFile("roman-joints"))!);
