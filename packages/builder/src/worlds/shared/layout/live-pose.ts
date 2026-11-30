// A live pose that sits in a seat a static figure already draws.
export const atSeat = (pose: { seated?: boolean | undefined; moving?: boolean | undefined }): boolean => !!pose.seated && !pose.moving;
