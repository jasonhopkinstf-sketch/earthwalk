#pragma once

#include "CoreMinimal.h"

/**
 * How animals, cars and trains move: the one rule every client follows (docs/PROTOCOL.md, "Life",
 * "Traffic" and "Trains"). This is a port of server/public/js/lifemotion.js and trafficmotion.js and
 * must give the same answers, so a Windows player and a browser player see the same cow in the same
 * place. Where a thing is at a moment comes from its identity and the shared clock alone.
 *
 * To check the port: node game/Tools/life-vectors.mjs <file>, then run the game with -EWLifeTest=<file>.
 *
 * Everything here is in the browser's terms: metres, x east and y south, compass headings in degrees.
 */
namespace EarthLife
{
	/** The same hash as server/src/geo.ts. */
	uint32 Hash32(uint32 A, uint32 B = 0);
	inline double Unit(uint32 A, uint32 B) { return Hash32(A, B) / 4294967296.0; }

	/** Seconds per step, the share of a step spent walking, pace in m/s, and how often it calls (0: never). */
	struct FSpecies
	{
		const TCHAR* Name;
		double Step;
		double Walk;
		double Pace;
		int32 Call;
		bool bFly; // the flock that circles overhead
		bool bLap; // a tractor or a boat going round its home
	};
	/** Null for an animal this game does not know. */
	const FSpecies* FindSpecies(const FString& Name);

	/** How an animal's legs go as it walks: the same numbers as LEGS in lifemotion.js, for tuning by eye. Only how it looks. */
	namespace Legs
	{
		constexpr double MaxCadence = 2.5; // strides a second at most, at the quickest point of a walk
		constexpr double Swing = 0.45; // how far a leg swings each way, radians, for an animal with room for its stride
		constexpr double MinSwing = 0.12; // and the least, for one whose feet had to be slowed a great deal
		constexpr double Hold = 0.1; // 0 swings like a pendulum; up to 0.11 holds each end of a swing
		constexpr double Bounce = 0.03; // metres the body rises with each footfall
	}
	struct FLegGait
	{
		double Stride;
		double Swing;
	};
	/** The same sums as legGait() in lifemotion.js: a longer stride if the legs would go too fast, and a smaller swing with it. */
	inline FLegGait LegGait(double StrideM, double Pace)
	{
		const double Stride = FMath::Max(StrideM, (1.5 * Pace) / Legs::MaxCadence); // a walk peaks at 1.5 times its pace
		return { Stride, FMath::Max(Legs::MinSwing, Legs::Swing * FMath::Sqrt(StrideM / Stride)) };
	}
	/** The same as legSwing() in lifemotion.js: from -1 to 1, held at each end, quick through the middle. */
	inline double LegSwing(double Phase)
	{
		return (FMath::Sin(Phase) + Legs::Hold * FMath::Sin(3.0 * Phase)) / (1.0 - Legs::Hold);
	}

	constexpr double CallSlot = 3.0;

	struct FHome
	{
		uint32 Id = 0;
		const FSpecies* Species = nullptr;
		int32 N = 1;
		double R = 1.0;
	};

	struct FCreature
	{
		uint32 Id = 0;
		double X = 0.0; // metres east of the home's centre
		double Y = 0.0; // metres south of it
		double Alt = 0.0; // metres above the ground at the home's centre (flocks only)
		double Yaw = 0.0; // compass heading in degrees
		bool bMoving = false;
		double Gait = 0.0; // metres moved so far in this step
		double Pace = 0.0; // metres a second right now
		bool bGraze = false;
	};

	inline uint32 MemberId(uint32 HomeId, int32 K) { return Hash32(HomeId, static_cast<uint32>(K + 1)); }

	/** Where animal K of a home is at shared time T (seconds since 1970 on the server's clock). */
	FCreature CreatureAt(const FHome& Home, int32 K, double T);

	/** When animal Id calls during call slot Slot (= floor(T / CallSlot)); false when it stays quiet. */
	bool CallTime(uint32 Id, const FSpecies& Species, int64 Slot, double& OutTime);

	/** A car at rest beside a trip's road: how far along the path, and how far to the side (positive: to the right of the way out). */
	struct FKerbSpot
	{
		double Along = 0.0;
		double Aside = 0.0;
		uint64 Key = 0; // whose spot it is: ParkedKey or RestKey
	};
	inline uint64 ParkedKey(uint32 Id) { return (uint64(1) << 32) | Id; }
	/** Where a trip's own car waits: at the start of its trip, or (bFar) at the far end. */
	inline uint64 RestKey(uint32 TripId, bool bFar) { return (uint64(bFar ? 3 : 2) << 32) | TripId; }
	/** A car somebody has left standing, or a taxi waiting for its fare. */
	inline uint64 StandingKey(uint32 Thing) { return (uint64(4) << 32) | Thing; }

	/** A car's trip or a train's run, ready to replay. Path is x, y, seconds, three numbers a point. */
	struct FTrip
	{
		uint32 Id = 0;
		double W = 0.0;
		bool bLeft = false;
		double Da = 1.0;
		double Db = 1.0;
		TArray<double> Path;
		/**
		 * Where the trip crosses a bridge or runs through a tunnel: for each point of the path, how far the
		 * road or the rails are above the terrain there (below, in a tunnel). Empty for a trip on the ground.
		 */
		TArray<double> Lift;

		int32 N = 0;
		TArray<double> Dist;
		double Time = 0.0;
		double Length = 0.0;
		double Period = 0.0;
		/**
		 * What stands at the kerbs of the trip's road, for the car to steer out round (SetSpots). Not part of the
		 * trip itself, and told to it again whenever the cars about change: so it may be set on a trip held const.
		 */
		mutable TArray<FKerbSpot> Spots;
		/** The two lists Spots is made of: what stands at the kerbs for good (SetSpots), and what has been left there for the time being (MoreSpots). */
		mutable TArray<FKerbSpot> Base;
		mutable TArray<FKerbSpot> More;
		/** Which telling of the spots this trip last had (for whoever keeps count; -1: none yet). */
		mutable int32 SpotsRev = -1;
		/**
		 * A guided car's way (GuideTrip): Path is the car's own lane, not the middle of the road, and is measured in
		 * metres where a trip's is in seconds. Room: how far it can draw in to its kerb from that lane.
		 */
		bool bLaned = false;
		double Room = 0.0;
		/**
		 * A one-way trip (trafficmotion.js, under that name): along a carriageway where traffic goes one way only. The
		 * car drives the length of Path, is away for Da seconds, and comes in again at the start. Shift (Prepare): how
		 * far to the right of the path the line it keeps to is, a lane of a carriageway wide enough for two.
		 */
		bool bOne = false;
		double Shift = 0.0;
	};
	/** A carriageway this wide or wider has two lanes; and a one-way trip's car comes in and goes out over so many metres. */
	constexpr double OneTwoLanesM = 6.0;
	constexpr double FadeM = 6.0;
	/** Away, it makes up what it is behind until it is this many seconds from coming in again. */
	constexpr double OneSettleS = 2.0;
	void Prepare(FTrip& Trip);

	/** The point D metres along the middle of the road, or along the track. */
	FVector2D PointAt(const FTrip& Trip, double D);
	/** How far above the terrain (below, in a tunnel) a trip or a run is, D metres along it: liftAt of trafficmotion.js. 0 on the ground. */
	double LiftAt(const FTrip& Trip, double D);
	/** Compass heading of the path D metres along it, taken across Reach metres either side. */
	double HeadingAt(const FTrip& Trip, double D, double Reach = 3.0);

	struct FTripPose
	{
		double X = 0.0;
		double Y = 0.0;
		double Yaw = 0.0;
		bool bMoving = false;
		int32 Leg = 0; // 0 waiting at the start, 1 driving out, 2 waiting at the far end, 3 driving back
		double Pace = 0.0;
		bool bInLane = false;
		double Lift = 0.0; // metres above the terrain: on a bridge, or on the ramp up to one
		double Rolled = 0.0; // metres driven since it last set off: what its wheels have turned through
		bool bOut = false; // it has steered out of its lane round a car at the kerb
		bool bOver = false; // it is further towards the middle of the road than its lane, moving or not
		bool bGone = false; // a one-way trip's car, away between two runs: not drawn, and it stands for nothing
		double Fade = 1.0;  // its size as it comes in and goes (a one-way trip's; 1 for any other)
		double Until = 0.0; // away: how many seconds of its timetable it has still to be away
	};
	/** Where a car is at shared time T. Every car the trip knows of at its kerbs (SetSpots) counts as standing there. */
	FTripPose TripPose(const FTrip& Trip, double T);

	// ---- cars at the kerb, and giving way: trafficmotion.js over again, under the same names. Keep the two in step.
	/** A car, for keeping cars out of each other: how long and how wide, in metres. */
	constexpr double CarLong = 4.3;
	constexpr double CarWide = 1.85;
	/** The air a moving car leaves between itself and a car at the kerb. */
	constexpr double KerbGap = 0.4;
	/** And how much of that it gives up to squeeze by a car that stands drawn in for it (Tight, the way out of a jam). */
	constexpr double KerbSqueeze = 0.25;
	/** Two cars whose middles are this near along the road are side by side; a car steers out round one over SwerveM more. */
	constexpr double AbeamM = CarLong + 0.2;
	constexpr double SwerveM = 10.0;
	/** How much of the turn its path makes a car's body shows as it steers over. */
	constexpr double SteerShown = 0.5;
	/** At an end of its trip a car is let in to the kerb, or out from it, over this many metres, whatever stands next door. */
	constexpr double EndFreeM = 4.6;

	struct FAlong
	{
		double Along = 0.0;
		double Aside = 0.0;
		double D = TNumericLimits<double>::Max();
	};
	/** Where a point is against a trip's path: how far along the middle of the road, how far to the side of it, and how far off. */
	/** (From, To: only the stretch of the path between so many metres along it, for a way that comes back past itself.) */
	FAlong AlongOf(const FTrip& Trip, double X, double Y, double From = -TNumericLimits<double>::Max(), double To = TNumericLimits<double>::Max());
	/** A car at rest, in the trip's own metres, and whose spot it is. */
	struct FSpotAt
	{
		double X = 0.0;
		double Y = 0.0;
		uint64 Key = 0;
	};
	/** Tells a trip what stands at the kerbs of its road (its own two resting places are left out). */
	void SetSpots(const FTrip& Trip, const TArray<FSpotAt>& Spots);
	/** And what else stands beside it for the time being: the cars people have left standing, and a taxi waiting for its fare. */
	void MoreSpots(const FTrip& Trip, const TArray<FSpotAt>& Spots);
	/**
	 * Where a car is at shared time T, when what stands at each of its kerb spots is asked for: Hold says how
	 * much a spot counts just now (1 a car at rest there, 0 nothing). Tuck (0 to 1) draws the car in to its own
	 * kerb as far as there is room: a car standing to let another by. Tight (0 to 1) has it pass closer to what
	 * stands at the kerbs: a car squeezing by one that stands drawn in for it.
	 */
	FTripPose TripPose(const FTrip& Trip, double T, TFunctionRef<double(uint64 Key)> Hold, double Tuck = 0.0, double Tight = 0.0);

	// ---- a guided car (trafficmotion.js, under that heading): a taxi on its way to its fare, and a taxi or a car
	// driving somebody to a place. It has no timetable, but it steers round what stands at the kerbs and gives way.
	/**
	 * The way of a guided car, ready for GuidePose and GiveWay. Pts are the points of its lane, x east and y south;
	 * W, when the server says, the width of the narrowest road on the way.
	 */
	FTrip GuideTrip(uint32 Id, bool bLeft, const TArray<FVector2D>& Pts, double W = 0.0);
	/** Where a guided car is, Along metres down its way: on its lane, or out round what stands beside it. Standing, at the end. */
	FTripPose GuidePose(const FTrip& Trip, double Along, TFunctionRef<double(uint64 Key)> Hold, double Tuck = 0.0, double Tight = 0.0);
	/** A guided car that somebody's game moves steers for a point of its way this far ahead at the most, and nearer the nearer it is to the line. */
	constexpr double AimMostM = 7.0;
	constexpr double AimLeastM = 0.3;
	/** Held back this far (Go below it) it only draws in to its kerb, at this pace (metres a second). */
	constexpr double CreepBelow = 0.15;
	constexpr double CreepPace = 1.0;
	struct FGuideAim
	{
		double X = 0.0;
		double Y = 0.0;
		double Yaw = 0.0;  // the way the line runs there
		double Off = 0.0;  // how far from its line the car is now
		bool bCreep = false;
	};
	/**
	 * Where a guided car steers for, when it is moved a step at a time by whoever drives it: guideAim of
	 * trafficmotion.js. Step: how far it goes in a moment. Go: 1 free, 0 held back for another car.
	 */
	FGuideAim GuideAim(const FTrip& Trip, double Along, double X, double Y, double Step, TFunctionRef<double(uint64 Key)> Hold, double Tuck = 0.0, double Go = 1.0, double Tight = 0.0);
	/** Where a trip's car stands while it waits: at the start of its trip, or (bFar) at the far end. */
	FTripPose RestPose(const FTrip& Trip, bool bFar);

	/** A car's box on the ground: its middle, and the way it faces (a unit; x east, y south). */
	struct FCarBox
	{
		double X = 0.0;
		double Y = 0.0;
		double Fx = 0.0;
		double Fy = -1.0;
	};
	/** Whether two cars' boxes are inside each other. For giving way a car counts as a little larger than it is. */
	bool BoxesMeet(const FCarBox& A, const FCarBox& B, double Long = CarLong + 0.5, double Wide = CarWide + 0.1);

	/** How far ahead a car looks, in seconds of its own timetable: seven near, then seven far (for a car coming the other way through a narrow stretch). */
	constexpr int32 NumNear = 7;
	constexpr int32 NumLooks = 14;
	/**
	 * A driven car that passes (FGivingCar::bPasses) does not wait behind a slower car going its way: it goes by
	 * it. It looks this many seconds of its own going ahead, and so many metres more; and a car is in its lane
	 * when it is no further to the side of it than this.
	 */
	constexpr double PassAheadS = 2.5;
	constexpr double PassAheadM = 10.0;
	constexpr double PassLaneM = 2.4;
	/**
	 * Two cars that have waited for each other this long are let through each other, so nothing stands for ever.
	 * The one that is out round a car at the kerb goes first, and for GhostS it waits for no car; the one drawn in
	 * at its own kerb stays there KerbStuckS longer, so that where there is just room the first squeezes by it.
	 */
	constexpr double StuckS = 8.0;
	constexpr double KerbStuckS = 7.0;
	constexpr double GhostS = 8.0;
	/** The longest a car falls behind its timetable before it stops waiting for anything. */
	constexpr double LagMostS = 90.0;
	/** What a car keeps from one moment to the next of giving way. */
	struct FGiveState
	{
		double Lag = 0.0;   // seconds behind its timetable
		double Rate = 0.0;  // how fast it is falling behind: 1 standing still
		double Tuck = 0.0;  // drawn in to its kerb, to let another by
		double Tight = 0.0; // passing closer than it would choose to what stands at the kerbs: let out of a jam
		double From = 0.0;  // a one-way trip's car: what it was behind as it last came in (that much does not count against its waiting on the road)
		double Stuck = 0.0;
		double Ghost = 0.0; // until this time it waits for no car: the way out of a jam
		bool bBlocked = false;
		bool bByCar = false;
		bool bPass = false; // a driven car that passes: it is going by a slower car in its lane just now, and steers out for it
	};
	/**
	 * A car taking part in giving way. One on its timetable has its Trip and its St. A guided car (bGuide) has the
	 * Trip of its way (GuideTrip), how far Along it is, the Pace it goes at when nothing holds it and, when it is
	 * not quite where its way has it, where it really is (bAt, AtX, AtY, AtYaw). A loose car (bLoose) is one
	 * somebody drives with their own hands, or has left standing: it has no Trip, only where it is and how fast it
	 * goes; nobody here can make it wait, so the others wait for it. Id says which car it is, for any of them.
	 */
	struct FGivingCar
	{
		const FTrip* Trip = nullptr;
		FGiveState* St = nullptr;
		uint32 Id = 0;
		bool bGuide = false;
		double Along = 0.0;
		double GuidePace = 0.0;
		bool bPasses = false; // a guided car that goes by a slower car in its lane, and does not wait behind it
		bool bAt = false;
		double AtX = 0.0;
		double AtY = 0.0;
		double AtYaw = 0.0;
		bool bLoose = false;
		double LooseX = 0.0;
		double LooseY = 0.0;
		double LooseYaw = 0.0;
		double LooseSpeed = 0.0;
		bool bHidden = false; // (worked out: a one-way trip's car that is away just now)
		FTripPose Pose;
		FCarBox Box;
		FCarBox Ahead[NumLooks];
		bool bAhead[NumLooks] = {};
		bool bGoing = false;
		int32 Rank = 0;
		int32 Waits = 0;
		bool bJam = false;
		bool bPassing = false; // (worked out: it is going by a car just now)
	};
	/**
	 * One moment of giving way, for the cars a game has (giveWay of trafficmotion.js). Afterwards each has its
	 * Pose: where it is now, lag and all. Gone: whether a parked or a standing car's spot is empty just now (by its
	 * ParkedKey or StandingKey). Also: whether something else is in a car's way (a player), which holds it back the
	 * same. OutRests, when given, is filled with how much each trip's car stands at its two ends just now (by
	 * RestKey): with Gone, that is what Hold answers for a pose worked out afterwards.
	 */
	void GiveWay(TArray<FGivingCar>& Cars, double T, double Dt, TFunctionRef<bool(uint64 Key)> Gone, TFunctionRef<bool(const FGivingCar& Car)> Also, TMap<uint64, double>* OutRests = nullptr);

	struct FTrainPose
	{
		double Along = 0.0; // metres along the track
		bool bBack = false;
		bool bMoving = false;
		int32 Leg = 0;
		double Stood = 0.0; // how many seconds it has been standing at the end of its run it is at (legs 0 and 2), else 0
	};
	FTrainPose TrainPose(const FTrip& Train, double T);

	// A train that carries on (trafficmotion.js, under that heading): a train's own run ends where its square of the
	// map does, and somebody riding does not want to be taken back, so where the track goes on their train goes along it.
	/** How long a train stands at the end of its run before it carries on down the line with whoever is aboard. */
	constexpr double ThroughDwellS = 6.0;
	/** Two runs are the same track going on when an end of each is this near the other, and they point much the same way. */
	constexpr double JoinM = 12.0;
	/** A run gone along once, by a clock of its own: Since seconds after setting off from one end (the far end when bBack). */
	struct FRunPose
	{
		double Along = 0.0;
		bool bMoving = false;
		bool bDone = false; // it has reached the other end
	};
	FRunPose RunPose(const FTrip& Train, double Since, bool bBack);
	/**
	 * The run a train goes on along from one end of its own (bFar: its far end, else its start): of Others, the one with
	 * an end nearest that point, within JoinM, that leads on much the way the train was going. Null when there is none.
	 * bOutBack: it is entered at its far end, and so run backwards.
	 */
	const FTrip* JoinOf(const FTrip& Train, bool bFar, const TArray<const FTrip*>& Others, bool& bOutBack);

	/**
	 * Runs the numbers of game/Tools/life-vectors.mjs through this port and logs the largest difference.
	 * Returns false when the file cannot be read or something is out by more than a hair.
	 */
	bool RunSelfTest(const FString& JsonFile);
}
