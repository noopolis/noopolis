// Every place in a world exists for a reason: the needs it serves and the hours it
// is open. Members (residents, staff, pupils) may arrive outside those hours to open
// up; visitors come only while the place is open. Routines read these declarations.
export const PLACE_NEEDS = ["home", "work", "school", "shopping", "eating", "leisure"];

const purposes = {
  house: { needs: ["home"], hours: ["00:00", "24:00"] },
  school: { needs: ["school", "work"], hours: ["07:30", "17:00"] },
  park: { needs: ["leisure"], hours: ["06:00", "22:00"] },
  mall: { needs: ["shopping", "leisure"], hours: ["10:00", "21:00"] },
  restaurant: { needs: ["eating"], hours: ["11:30", "23:00"] },
  market: { needs: ["work", "shopping"], hours: ["07:00", "19:00"] },
  library: { needs: ["work", "leisure"], hours: ["09:00", "20:00"] },
  hospital: { needs: ["work"], hours: ["00:00", "24:00"] },
  airport: { needs: ["work"], hours: ["00:00", "24:00"] },
  summit: { needs: ["work"], hours: ["07:00", "22:00"] },
  apartments: { needs: ["home"], hours: ["00:00", "24:00"] },
};
const workplace = { needs: ["work"], hours: ["07:00", "19:00"] };

export const minuteOf = clock => { const [h, m] = clock.split(":").map(Number); return h * 60 + m; };

// The purpose of a laid-out place: its use first, then its kind, then an ordinary workplace.
export function placePurpose(place) {
  return purposes[place.use] || purposes[place.kind] || workplace;
}

export function isOpen(place, minute) {
  const [open, close] = placePurpose(place).hours.map(minuteOf);
  return minute >= open && minute <= close;
}

export function serves(place, need) {
  return placePurpose(place).needs.includes(need);
}
