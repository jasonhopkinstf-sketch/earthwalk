#pragma once

#include "CoreMinimal.h"

/**
 * Being driven somewhere (a taxi, your own car): how fast, and what the camera at the roadside sees. Sums only,
 * the same ones under the same numbers as server/public/js/driveplan.js. Keep the two in step.
 */
namespace EarthDrive
{
	/**
	 * The paces of a drive: so many times the road's own speed. The keys 1 and 2 step down and up them while
	 * the car drives. (At the top ones the world is built as fast as the car arrives, and it waits when it is not.)
	 */
	inline constexpr double Paces[] = { 0.25, 0.5, 1.0, 2.0, 4.0, 8.0 };
	inline constexpr int32 NumPaces = UE_ARRAY_COUNT(Paces);
	inline const TCHAR* const PaceWords[] = { TEXT("at a crawl"), TEXT("slowly"), TEXT("at the road's own speed"), TEXT("fast"), TEXT("very fast"), TEXT("really fast") };

	/** Which of Paces is nearest to a pace. */
	inline int32 PaceIndex(double Pace)
	{
		int32 At = 2;
		for (int32 i = 0; i < NumPaces; ++i)
		{
			if (FMath::Abs(Paces[i] - Pace) < FMath::Abs(Paces[At] - Pace))
			{
				At = i;
			}
		}
		return At;
	}
	/** The pace a step slower (By -1) or faster (1) than Pace, among Paces. */
	inline double PaceStep(double Pace, int32 By) { return Paces[FMath::Clamp(PaceIndex(Pace) + By, 0, NumPaces - 1)]; }
	/** A pace in words: "fast". */
	inline const TCHAR* PaceName(double Pace) { return PaceWords[PaceIndex(Pace)]; }

	/**
	 * The road's speed Along metres down a way, in metres a second: Dist is how far along the way each of its
	 * points is, and Kmh the speed the server gave for each (docs/PROTOCOL.md, "Doing as asked": v).
	 */
	inline double SpeedAt(const TArray<double>& Dist, const TArray<double>& Kmh, double Along)
	{
		const int32 N = FMath::Min(Dist.Num(), Kmh.Num());
		if (N == 0)
		{
			return 0.0;
		}
		if (Along <= Dist[0])
		{
			return Kmh[0] / 3.6;
		}
		if (Along >= Dist[N - 1])
		{
			return Kmh[N - 1] / 3.6;
		}
		int32 Lo = 0, Hi = N - 1;
		while (Hi - Lo > 1)
		{
			const int32 Mid = (Lo + Hi) / 2;
			if (Dist[Mid] <= Along)
			{
				Lo = Mid;
			}
			else
			{
				Hi = Mid;
			}
		}
		const double Span = Dist[Hi] - Dist[Lo];
		const double F = Span > 0.0 ? (Along - Dist[Lo]) / Span : 0.0;
		return (Kmh[Lo] + (Kmh[Hi] - Kmh[Lo]) * F) / 3.6;
	}

	/** A car pulls away at this many metres a second squared and brakes at that many, times the pace it is driven at. */
	inline constexpr double Pull = 3.0;
	inline constexpr double Brake = 7.0;
	/** The car's speed a moment (Dt seconds) on: towards Want, no quicker than a car gathers and sheds speed. */
	inline double EaseSpeed(double Now, double Want, double Dt, double Pace = 1.0)
	{
		const double Quick = FMath::Max(1.0, Pace);
		return Want > Now ? FMath::Min(Want, Now + Pull * Quick * Dt) : FMath::Max(Want, Now - Brake * Quick * Dt);
	}

	/** It looks as far ahead as it drives in so many seconds, and waits when the world is unbuilt within so many metres. */
	inline constexpr double EdgeLookS = 2.0;
	inline constexpr double EdgeStopM = 12.0;
	/** With all it looks at built, the edge of the world is this far off: no nearer than it need care about. */
	inline constexpr double EdgeNone = 1.0e12;
	/**
	 * How fast a driven car may go with Left metres of built world ahead of it, in metres a second: no faster than
	 * it can stop from before the edge. So it eases off as it catches the builders up, and does not stop dead and
	 * shoot off again.
	 */
	inline double EdgeSpeed(double Left, double Pace = 1.0)
	{
		return FMath::Sqrt(2.0 * Brake * FMath::Max(1.0, Pace) * FMath::Max(0.0, Left - EdgeStopM));
	}

	/** A drive faster than the road comes down to the road's own speed over its last so many metres, so that it arrives and does not shoot past. */
	inline constexpr double ArriveM = 150.0;
	/** The pace a drive goes at with Left metres of its way to go: the pace chosen, less towards the end of the last leg (bMore: this is not the last). */
	inline double ArrivePace(double Pace, double Left, bool bMore)
	{
		return bMore || Pace <= 1.0 || Left >= ArriveM ? Pace : 1.0 + ((Pace - 1.0) * FMath::Max(0.0, Left)) / ArriveM;
	}

	/** A driven car pulls out this far from its lane to go by a slower one, and is out or back in about a second. */
	inline constexpr double PassM = 2.9;
	inline constexpr double PassEase = 2.5;
	/** At the end of a leg, or where the world is not built yet, a driven car waits this long before it does the rest in one jump. */
	inline constexpr double WaitS = 45.0;
	/** How many places of its way a driven car looks at, between itself and as far ahead as it looks, for world that is not built yet. */
	inline constexpr int32 UnbuiltLooks = 6;
	/** Of the leg a car is on, so many points behind the car are kept when the next leg is added to it. */
	inline constexpr int32 JoinBehind = 6;

	/**
	 * The way on, when the next leg of a long drive comes: what is left of the leg the car is on (Path, x east and
	 * y south, with Kmh for each point when the server gave speeds) from a little behind where the car is, and then
	 * the new leg. The new leg begins where the old one ends, and that point is not kept twice. With no speeds for
	 * one of the two there are none for the whole. Path and Kmh are changed in place.
	 */
	inline void JoinLegs(TArray<FVector2D>& Path, TArray<double>& Kmh, const TArray<FVector2D>& Next, const TArray<double>& NextKmh, double AtX, double AtZ)
	{
		if (Path.Num() < 2 || Next.Num() == 0)
		{
			Path = Next;
			Kmh = NextKmh;
			return;
		}
		int32 Near = 0;
		for (int32 i = 1; i < Path.Num(); ++i)
		{
			if (FMath::Sqrt(FMath::Square(Path[i].X - AtX) + FMath::Square(Path[i].Y - AtZ)) < FMath::Sqrt(FMath::Square(Path[Near].X - AtX) + FMath::Square(Path[Near].Y - AtZ)))
			{
				Near = i;
			}
		}
		const int32 From = FMath::Max(0, Near - JoinBehind);
		int32 To = Path.Num();
		while (To > From && FMath::Sqrt(FMath::Square(Path[To - 1].X - Next[0].X) + FMath::Square(Path[To - 1].Y - Next[0].Y)) < 1.5)
		{
			--To;
		}
		const bool bSpeeds = Kmh.Num() == Path.Num() && NextKmh.Num() == Next.Num();
		TArray<FVector2D> Joined;
		TArray<double> Speeds;
		Joined.Reserve(To - From + Next.Num());
		for (int32 i = From; i < To; ++i)
		{
			Joined.Add(Path[i]);
			if (bSpeeds)
			{
				Speeds.Add(Kmh[i]);
			}
		}
		Joined.Append(Next);
		if (bSpeeds)
		{
			Speeds.Append(NextKmh);
		}
		Path = MoveTemp(Joined);
		Kmh = MoveTemp(Speeds);
	}

	// ---------------------------------------------------------------- the camera at the roadside
	//
	// A view of the ride as a film would show it: the camera is somewhere beside the road ahead, and watches the
	// car come, go by and drive off; then the next shot. Some shots stand still and some go along with the car.

	/**
	 * A shot. Standing (bRide false): the camera stands Side metres from the road and Up over the ground, at the
	 * spot the car reaches in Lead seconds, and turns to watch it; its lens is as long as it takes for Tall metres
	 * to fill the picture where the ride is. Going along (bRide): Ahead metres in front of the car (behind, when
	 * negative), Side to its side and Up over the ground, looking at it through its own Lens (degrees, top to
	 * bottom). A shot lasts Least seconds at least and Most at most; a standing one is over as well once the car
	 * is Gone metres past it (more, the faster the car), or cannot be seen for a moment.
	 */
	struct FFilmShot
	{
		bool bRide;
		const TCHAR* Name;
		double Lead;
		double Ahead;
		double Side;
		double Up;
		double Least;
		double Most;
		double Gone;
		double Tall;
		double Lens;
	};
	/** The shots, in the order they come round. */
	inline constexpr FFilmShot FilmShots[] = {
		{ false, TEXT("kerb"), 3.2, 0.0, 5.5, 1.1, 2.5, 9.0, 45.0, 8.0, 0.0 },
		{ true, TEXT("beside"), 0.0, 5.0, 6.5, 1.0, 5.0, 7.0, 0.0, 0.0, 46.0 },
		{ false, TEXT("crane"), 4.0, 0.0, 12.0, 14.0, 3.0, 10.0, 70.0, 14.0, 0.0 },
		{ true, TEXT("leading"), 0.0, 11.0, 1.6, 0.8, 5.0, 7.0, 0.0, 0.0, 40.0 },
		{ false, TEXT("far side"), 3.6, 0.0, -8.0, 2.2, 2.5, 9.0, 55.0, 9.0, 0.0 },
		{ true, TEXT("over"), 0.0, -14.0, 0.0, 16.0, 5.0, 8.0, 0.0, 0.0, 50.0 },
	};
	inline constexpr int32 NumFilmShots = UE_ARRAY_COUNT(FilmShots);
	/** In a tunnel there is nowhere to stand but in it: the camera follows close behind, until the daylight. */
	inline constexpr FFilmShot FilmTunnel = { true, TEXT("tunnel"), 0.0, -7.5, 0.0, 1.7, 1.0, 1e9, 0.0, 0.0, 60.0 };

	/** The longest lens a standing shot uses, as the angle it sees from top to bottom, in degrees. */
	inline constexpr double FilmLongLens = 11.0;
	/**
	 * The lens of a shot, as the angle it sees from top to bottom in degrees: its own for one that goes along; for
	 * a standing one long while the ride is a way off (Far metres) and wider as it comes near. Never wider than
	 * Most, the lens of the game's other views.
	 */
	inline double FilmLens(const FFilmShot& Shot, double Far, double Most)
	{
		if (Shot.bRide)
		{
			return FMath::Min(Most, Shot.Lens);
		}
		return FMath::Min(Most, FMath::Max(FilmLongLens, FMath::RadiansToDegrees(2.0 * FMath::Atan(Shot.Tall / 2.0 / FMath::Max(Far, 0.5)))));
	}
	/** A ride this far above the ground under it is on a bridge: a standing shot's camera is then as high as the ride, beside the deck. */
	inline constexpr double FilmDeckM = 3.0;
	/** A standing shot looks no further ahead along the road than this, and no nearer. */
	inline constexpr double FilmLeadLeastM = 18.0;
	inline constexpr double FilmLeadMostM = 160.0;
	/** How far ahead of the car a standing shot's camera is put, going at Speed metres a second. */
	inline double FilmLead(const FFilmShot& Shot, double Speed) { return FMath::Clamp(Speed * Shot.Lead, FilmLeadLeastM, FilmLeadMostM); }
	/**
	 * Whether a shot is over. Age: seconds it has lasted; Past: how far the car is beyond the camera along its way
	 * (negative while it is still coming); Off: how far the car is from the camera; Hidden: for how many seconds
	 * the camera has not been able to see the car; Speed: how fast the car goes.
	 */
	inline bool FilmOver(const FFilmShot& Shot, double Age, double Past, double Off, double Hidden, double Speed)
	{
		if (Age < 0.4)
		{
			return false;
		}
		if (Hidden > 0.6)
		{
			return true; // behind a house: cut
		}
		if (Age < Shot.Least)
		{
			return false;
		}
		if (Age >= Shot.Most)
		{
			return true;
		}
		if (Shot.bRide)
		{
			return false;
		}
		return Past > Shot.Gone + Speed * 1.2 || Off > 260.0;
	}
	/**
	 * Where the camera of a shot stands or rides, on the ground plan (x east, y south): At is the point of the road
	 * it is set against and Yaw the way the road runs there (radians, 0 north, clockwise). Side metres to the right
	 * of the way the car goes; a shot is mirrored (bFlip) every other time round.
	 */
	inline FVector2D FilmSpot(const FFilmShot& Shot, const FVector2D& At, double Yaw, bool bFlip = false)
	{
		const double Side = Shot.Side * (bFlip ? -1.0 : 1.0);
		const double Ahead = Shot.bRide ? Shot.Ahead : 0.0;
		return FVector2D(At.X + FMath::Cos(Yaw) * Side + FMath::Sin(Yaw) * Ahead, At.Y + FMath::Sin(Yaw) * Side - FMath::Cos(Yaw) * Ahead);
	}
}
