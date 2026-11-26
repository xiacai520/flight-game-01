// Sky Courier — Aurora Run: tuning constants and shared dimensions.
// Every number that shapes the flight lives here so the flight model,
// the level generator and the renderer all agree on one set of rules.

export const VIEW_W = 1280;
export const VIEW_H = 720;

// The horizon line sits a little below the middle of the frame; everything
// above it is sky, everything below it is the ground plane.
export const HORIZON_Y = 430;

// Altitude in feet. The ground is 0; the ceiling keeps the plane in frame.
export const ALT_MIN = 0;
export const ALT_MAX = 3200;
export const ALT_START = 900;

// Speed in knots. 1 knot is about 0.514 metres per second.
export const SPEED_MIN = 60;
export const SPEED_CRUISE = 130;
export const SPEED_MAX = 245;
export const SPEED_BOOST = 235;

// Fuel: a full tank is 100 units.
export const FUEL_MAX = 100;
export const FUEL_START = 100;
export const FUEL_DRAIN_CRUISE = 0.42; // units per second at cruise
export const FUEL_DRAIN_BOOST = 1.2; // units per second on boost
export const FUEL_CAN_GAIN = 34;

// Lives and damage.
export const LIVES_START = 3;
export const INVULN_SECONDS = 2.2; // grace period after a hit or a crash
export const CRASH_ALTITUDE = 0;

// Lateral offset: -1 is the far left edge of the corridor, +1 the far right.
export const LANE_HALF = 1.0;
export const RING_HIT_ALT = 230; // feet of altitude slack through a ring
export const RING_HIT_LANE = 0.30; // lane slack through a ring
export const HAZARD_HIT_ALT = 170;
export const HAZARD_HIT_LANE = 0.22;
export const HAZARD_HIT_DIST = 130; // metres of along-route slack
export const CAN_HIT_ALT = 190;
export const CAN_HIT_LANE = 0.26;
export const CAN_HIT_DIST = 140;

// Scoring.
export const RING_POINTS = 100;
export const CAN_POINTS = 25;
export const COMBO_MAX = 5;
export const GATE_BONUS_FUEL = 2; // points per fuel unit left at a gate
export const GATE_BONUS_LIFE = 150; // points per life left at a gate

// Routes: three routes make the campaign. Each route is a list of rings
// spaced along it, then a golden gate at the end.
export const ROUTE_COUNT = 3;
export const ROUTE_SEED_BASE = 20261126;
export const RING_SPACING_M = 2600;
export const GATE_AFTER_LAST_RING_M = 900;

// Difficulty ramps per route (route index 0, 1, 2).
export const RINGS_PER_ROUTE = [8, 10, 12];
export const STORMS_PER_ROUTE = [3, 5, 7];
export const BIRDS_PER_ROUTE = [4, 7, 10];
export const CANS_PER_ROUTE = [4, 4, 5];
export const CRUISE_PER_ROUTE = [130, 145, 160];
export const RING_ALT_SPREAD = [700, 950, 1200]; // feet around the route centre
export const ROUTE_CENTRE_ALT = 1500;

// Visual constants for the chase view.
export const RING_WORLD_RADIUS = 150; // feet, drawn as an ellipse in the sky
export const GROUND_FAR_M = 14000; // how far ahead the terrain is drawn
export const PLANE_SCREEN_Y = 470; // where the plane sits in the frame
