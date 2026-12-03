#pragma once

#include "CoreMinimal.h"

/**
 * The first steps: six short things for somebody new to try, one at a time, each ticked off by doing it.
 * Look round, walk, fly, ride, write to the room, and find the menu. A small card at the top of the screen
 * says the step; nothing is stopped while it is up, and Backspace skips a step. It comes up by itself for
 * somebody who has never played (AEarthWalkHUD), and "The basics, step by step" in the menu shows it again.
 *
 * The same steps in the same words as the browser game's (server/public/js/basics.js);
 * server/test/basics.test.ts fails when they drift apart.
 */
namespace EarthBasics
{
	struct FStep
	{
		const TCHAR* Id;
		const TCHAR* Text;
	};

	// (One step to a line: the test reads every line here that begins with a brace and a TEXT.)
	inline const FStep Steps[] = {
		{ TEXT("look"), TEXT("Hold the left mouse button and drag to look around. The arrow keys turn you too.") },
		{ TEXT("walk"), TEXT("Walk with the W, A, S and D keys. Hold Shift to run.") },
		{ TEXT("fly"), TEXT("Press F to fly. Space goes up and C comes down. Press F again to land.") },
		{ TEXT("ride"), TEXT("Press C and your car comes to you. Walk up to it and press E to get in.") },
		{ TEXT("chat"), TEXT("Press Enter to write to the people in your room, and Enter again to send it.") },
		{ TEXT("menu"), TEXT("Press Tab to see everything you can do. \"Go to...\" takes you anywhere on Earth.") },
	};
	inline constexpr int32 Count = UE_ARRAY_COUNT(Steps);
	inline const TCHAR* const Done = TEXT("Those are the basics. Have fun exploring!");
	inline const TCHAR* const Foot = TEXT("Backspace skips this step");

	// How much of each thing counts as having done it.
	inline constexpr double TurnRad = 0.6;
	inline constexpr double WalkM = 5;
	inline constexpr double FlySeconds = 1.5;
}

/** What the player is doing now: the way they look in radians, where they are in metres, and the seconds since the last look. */
struct FEarthBasicsNow
{
	double Yaw = 0.0;
	double X = 0.0;
	double Z = 0.0;
	double Dt = 0.0;
	bool bOnFoot = false;
	bool bFlying = false;
	bool bRiding = false;
	bool bChatting = false;
	bool bMenu = false;
};

/** Which step is up, and how much of it has been done (Basics in basics.js, sum for sum). */
class FEarthBasics
{
public:
	/** A step is up. */
	bool IsOn() const { return At >= 0 && At < EarthBasics::Count; }
	/** Which step is up, from 0; -1 before, and the number of steps after. */
	int32 Index() const { return At; }
	const EarthBasics::FStep* Step() const { return IsOn() ? &EarthBasics::Steps[At] : nullptr; }

	void Begin()
	{
		At = 0;
		Fresh();
	}

	/** On to the next step, done or skipped. True when that was the last. */
	bool Next()
	{
		if (!IsOn())
		{
			return false;
		}
		++At;
		Fresh();
		return !IsOn();
	}

	void Stop() { At = -1; }

	/** True when what the player is doing finishes the step that is up (the caller then calls Next). */
	bool Tick(const FEarthBasicsNow& Now)
	{
		if (!IsOn())
		{
			return false;
		}
		if (bHasWas)
		{
			Turned += FMath::Abs(FMath::Atan2(FMath::Sin(Now.Yaw - WasYaw), FMath::Cos(Now.Yaw - WasYaw)));
			const double Moved = FMath::Sqrt(FMath::Square(Now.X - WasX) + FMath::Square(Now.Z - WasZ));
			if (Now.bOnFoot && !Now.bFlying && Moved < 4.0) // (a jump of more is being taken somewhere, not walking)
			{
				Walked += Moved;
			}
		}
		if (Now.bFlying)
		{
			Flew += Now.Dt;
		}
		bHasWas = true;
		WasYaw = Now.Yaw;
		WasX = Now.X;
		WasZ = Now.Z;
		const FString Id = EarthBasics::Steps[At].Id;
		if (Id == TEXT("look"))
		{
			return Turned >= EarthBasics::TurnRad;
		}
		if (Id == TEXT("walk"))
		{
			return Walked >= EarthBasics::WalkM;
		}
		if (Id == TEXT("fly"))
		{
			return Flew >= EarthBasics::FlySeconds && !Now.bFlying;
		}
		if (Id == TEXT("ride"))
		{
			return Now.bRiding;
		}
		if (Id == TEXT("chat"))
		{
			return Now.bChatting;
		}
		return Now.bMenu;
	}

private:
	void Fresh()
	{
		Turned = Walked = Flew = 0.0;
		bHasWas = false;
	}

	int32 At = -1;
	double Turned = 0.0;
	double Walked = 0.0;
	double Flew = 0.0;
	bool bHasWas = false;
	double WasYaw = 0.0;
	double WasX = 0.0;
	double WasZ = 0.0;
};
