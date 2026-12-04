#pragma once

#include "CoreMinimal.h"
#include "GameFramework/HUD.h"
#include "Templates/Function.h"
#include "InputCoreTypes.h"
#include "EarthBasics.h"
#include "EarthWalkHUD.generated.h"

class SEarthMenu;
class UEarthMiniMap;
class UEarthLunch;
class UEarthProgress;
class UEarthWeather;
class UEarthFlight;
class UEarthHome;
class UEarthCare;
class UEarthPlay;
class UEarthWorldMap;
class SEarthWalkOverlay;
class UEarthCompany;

/**
 * On-screen overlay: a status line, the chat log and the chat/command box, the header that names the
 * place, what E and T would do just now, the speech bubbles of things that have spoken, the
 * passport (P) and the list of things to show somebody (G). Over it, the menu of everything a
 * player can do (Tab), with its strip of buttons (EarthMenu.h).
 *
 * Anything typed that starts with "/" is a command (see /help); everything else is chat. Nothing
 * needs a command, though: the menu does all of it.
 */
UCLASS()
class AEarthWalkHUD : public AHUD
{
	GENERATED_BODY()

public:
	virtual void BeginPlay() override;
	virtual void EndPlay(const EEndPlayReason::Type EndPlayReason) override;
	virtual void Tick(float DeltaSeconds) override;

	/** Called by the overlay when the player presses Enter in the chat box. */
	void Submit(const FString& Text);
	void CloseChat();
	void AddLine(const FString& Text, const FLinearColor& Color = FLinearColor::White);

	/** Pointer free and visible; the mouse looks around only while a button is held. */
	static void ApplyGameInputMode(APlayerController* PC);

private:
	void OpenChat();
	void RunCommand(const FString& Command, const FString& Argument);
	void GoToPlace(const FString& Query);
	void GoToPerson(const FString& Name);
	/** Asks the server where a place is; `Found` runs only on success, failures are reported in the log. */
	void LookUpPlace(const FString& Query, TFunction<void(const FString& Name, double Lat, double Lon)> Found, bool bFromHere = false);
	void ShowPeople();
	/** /rooms: which rooms have people in them. */
	void ShowRooms();
	FString StatusText() const;
	/** The header that names the place the player is in: asks the server when they have moved to another square about a kilometre across. */
	void UpdateWhere();
	void LookUpWhere(const FString& Key, double Lat, double Lon);
	/** Riding, talking and telling things what to do; null until the world has made it. */
	UEarthCompany* Company() const;
	/** E, T, P and Esc, the line that says what E and T would do, and the speech bubbles. */
	void UpdateCompany(APlayerController* PC);
	/** The passport: the player's own journal, as the server keeps it. P opens and closes it. */
	void TogglePassport();
	void ClosePassport();
	/** "Show me...": the list of things to show somebody. G opens and closes it. */
	void ToggleShows();
	void CloseShows();
	/** Makes the player another animal (/animal bear, or the six in the passport): saved, and told to the room. */
	void BecomeAnimal(const FString& Animal);

public:
	/** One of the things to show was picked, with the mouse or by its number: the list goes away and the player is taken there. */
	void ShowChosen(const FString& Id);
	/** A button in the passport was pressed: buy or wear a hat, start or give up a hunt or an expedition, drop a favour. */
	void PassportAction(const FString& What, const FString& Id);
	/** Something in the menu or on the strip was chosen (EarthMenu.h): does it, or asks what it needs to know first. */
	void MenuAction(const FString& Id);
	/** Tab: the menu of everything there is to do, up or away. */
	void ToggleMenu();
	/** The box that asked "where to?" has its answer; nothing typed is a change of mind. */
	void AskDone(const FString& Typed);
	/** Says something to the thing being talked to: typed on the bubble's line, or one of its buttons. */
	void TalkSay(const FString& Text);
	/** Puts the "What's new" card away: its button, or Esc. */
	void CloseNews();
	/** A button of the "new version" card, or the news card's download: "news" what is in it, "get" the download, "later" away with the card. */
	void UpdateAction(const FString& Which);
	/** Esc on the bubble's line: the conversation is over. */
	void EndTalk() { CloseTalk(true); }
	/** Covers the screen with these words (the seeker at hide and seek, while the others hide); nothing takes it away. */
	void SetBlind(const FString& Text);
	/** The choice once a place is found was made: 0 go there now, 1 be flown there and watch; anything else is a change of mind. */
	void ChoiceDone(int32 Which);
	/** One of the six animals was picked from the cards ("" is a change of mind): the cards go, and the player is that animal. */
	void AnimalDone(const FString& Id);
	/** Asks the guide something in plain words (Q, the menu, "/guide ..."): the answer comes in the bubble at the foot of the screen. */
	void GuideAsk(const FString& Question);
	/** One of the buttons under the guide's answer that start the trip: take me there, call a taxi, go there now, show me. */
	void GuideGo(int32 Index);
	/** A button of the world map's card (EarthWorldMap.h): 0 a taxi to the place chosen, 1 a flight there, 2 there at once. */
	void MapGo(int32 How, const FString& Name, double Lat, double Lon);
	/**
	 * An arrow key in the chat box while a line is typed (the overlay hands them on): up keeps the walk going,
	 * down stops it, and left and right turn the player, for as long as they are held.
	 */
	void ChatArrow(const FKey& Key, bool bDown);
	/** For tests: the chat box was opened by a test command, and stays open though its window is not the one in front. */
	bool IsChatPinned() const { return bChatPinned; }
	/** Being flown somewhere, for the little map; null before the world is up. */
	const UEarthFlight* GetFlight() const { return Flight; }

private:

	void OpenMenu();
	void CloseMenu();
	void OpenAsk(const FString& Id);
	/** Z: the strip of buttons along the bottom, on or off, and remembered. */
	void ToggleStrip();
	/** Typing into the chat box or into the box that asks "where to?": the keys are letters, not commands. */
	bool Typing() const;
	/** "Go to a place..." from the menu: finds it, and offers to go at once or to be flown there (EarthFlight.h). */
	void GoChoose(const FString& Query);
	/** Looks a place up and flies there at once: "/flyto ...". */
	void FlyToPlace(const FString& Query);
	bool bChoiceOpen = false;
	/** "Change my animal" (the menu, the My animal button, "/animal" by itself): the six on cards to click, or to pick with 1 to 6. */
	void OpenAnimals(bool bFirst = false);
	bool bAnimalsOpen = false;
	/** The six have been offered unasked, once, to somebody never asked before (or it was found they had been): bFirst above. */
	bool bAnimalOffered = false;
	FString ChoiceName;
	double ChoiceLat = 0.0;
	double ChoiceLon = 0.0;
	/** The conversation with a thing, in its bubble at the foot of the screen (EarthMenu.h): T starts one. */
	void OpenTalk();
	void CloseTalk(bool bStopTalking);
	bool bTalkOpen = false;
	FString TalkNameShown;
	// The guide has the bubble (bTalkOpen is true as well): the question now up, and what its answer's buttons do.
	void OnGuideAnswer(const struct FEarthGuideAnswer& Answer);
	bool bGuideOpen = false;
	bool bGuideWaiting = false;
	FString GuideQuestion;
	FString GuidePlace;
	double GuideLat = 0.0;
	double GuideLon = 0.0;
	TArray<FString> GuideActs;  // for each button shown: "take", "taxi", "jump" or "show"
	TArray<FString> GuideShows; // and for "show", which Show me place
	FDelegateHandle GuideHandle;
	FDelegateHandle ErrorHandle;

	/** The little map in the top right corner (EarthMiniMap.h). M makes it large, hides it, and brings it back. */
	UPROPERTY()
	TObjectPtr<UEarthMiniMap> MiniMap;
	void CycleMap();
	/** N: the world map, up or away (and every other panel away first). */
	void OpenWorldMap();
	/** Food and hearts: the five hearts in the corner and the lunch box (EarthLunch.h). B opens and closes it. */
	UPROPERTY()
	TObjectPtr<UEarthLunch> Lunch;
	/** The progress bar under the hearts (EarthProgress.h). */
	UPROPERTY()
	TObjectPtr<UEarthProgress> Progress;
	/** The hour and the weather: the real sun, moon, cloud, rain, snow and fog (EarthWeather.h). */
	UPROPERTY()
	TObjectPtr<UEarthWeather> Weather;
	/** Tag, hide and seek, and the round-up (EarthPlay.h). */
	UPROPERTY()
	TObjectPtr<UEarthPlay> Play;
	/** Being flown to a place and watching (EarthFlight.h). */
	UPROPERTY()
	TObjectPtr<UEarthFlight> Flight;
	/** A house of your own: the names over doors and the furnishing panel (EarthHome.h). H is the home key. */
	UPROPERTY()
	TObjectPtr<UEarthHome> House;
	/** Games with animals: thoughts over hungry ones, the tricks panel and its lessons (EarthCare.h). K is the tricks key. */
	UPROPERTY()
	TObjectPtr<UEarthCare> Care;
	/** The world map: a street map to look round on and choose a place from (EarthWorldMap.h). N opens it and puts it away. */
	UPROPERTY()
	TObjectPtr<UEarthWorldMap> WorldMap;
	/** -EWRun's commands still to run, one after another, and when the next may (a "wait_3" among them holds the rest up). */
	TArray<FString> RunQueue;
	double RunNextAt = 0.0;

	/**
	 * "What's new": asks the server what has been added since the version this player last saw the
	 * notes of, and shows it on a card. bOnlyNew is the look on arriving, which shows nothing when
	 * nothing is new; otherwise (from the menu) the newest few are shown whatever was seen.
	 */
	void OpenNews(bool bOnlyNew);
	bool bNewsOpen = false;
	bool bNewsChecked = false;
	bool bStartSaid = false; // somebody new has been told where they are standing

	// The first steps for somebody new (EarthBasics.h): a card at the top of the screen with one thing to try at a time.
	void BeginBasics();
	/** On to the next of the first steps: the one that was up is done, or skipped (Backspace). */
	void NextBasics();
	void ShowBasics();
	FEarthBasics Basics;
	bool bBasicsChecked = false; // whether to show them by themselves has been decided, once per launch
	double BasicsDoneAt = 0.0;   // when the last was done: the card that says so goes a few seconds later
	bool bBasicsCovered = false; // something else is up where the card is, and it has stood aside

	// Walking on while a line of chat is typed: the arrows the chat box has handed on, and when the last came.
	bool bChatLeft = false;
	bool bChatRight = false;
	double ChatTurnAt = 0.0;
	bool bCruiseSaid = false; // the line about walking on while typing has been said this launch
	bool bChatPinned = false;
	bool bNewsAsking = false;// the look on arriving has been asked of the server and has no answer yet
	double NewsClosedAt = 0.0;

	// A newer version than this game is out (the server's GET /v1/installer names the newest installer published):
	// a small card says so, with what is in it and the download. Asked on arriving and every half hour after;
	// bSay is the asking from the menu, which answers in words whichever way it is.
	void CheckUpdate(bool bSay);
	FString UpdateVersion;          // the newest installer's version when it is newer than this game, else empty
	FString UpdateName;             // its file's name
	int32 UpdateMb = 0;
	double UpdateAskedAt = -1.0e9;
	bool bUpdateLater = false;      // "Later" was pressed: the card stays away for this launch
	bool bUpdateShown = false;
	bool bUpdatePretend = false;    // -EWUpdateTest=<version>: for tests, and the download is only logged

	TSharedPtr<SEarthMenu> Menu;
	bool bMenuOpen = false;
	bool bAskOpen = false;
	bool bStripOn = true;
	bool bMenuTookEsc = false; // Esc has just put the menu away, and is not also "leave the game?"
	bool bMenuTested = false;
	double AskOpenedAt = 0.0;
	FString AskAction;
	TSharedPtr<SEarthWalkOverlay> Overlay;
	FDelegateHandle ChatHandle;
	FDelegateHandle NoticeHandle;
	FDelegateHandle WelcomeHandle;
	FDelegateHandle RoomsHandle;
	bool bRoomsSaid = false; // the other rooms with people in them are said once after arriving in a room
	/** "garden: Pat, Sam and 2 more" */
	static FString RoomLine(const struct FEarthRoomRow& Row);
	/** The rooms with people in them, other than mine. */
	TArray<struct FEarthRoomRow> OtherRooms() const;
	void SayRooms();
	/** The rooms to offer for "Change room...": those with people in them now, then the ones I have been in before. */
	void RoomChoices(TArray<FString>& Labels, TArray<FString>& Answers) const;
	FDelegateHandle JournalHandle;
	FDelegateHandle StampHandle;
	bool bCompanyBound = false;
	bool bPassportOpen = false;
	bool bPassportTested = false;
	bool bShowsOpen = false;
	bool bShowsTested = false;
	bool bRunTested = false;
	double QuitAskedAt = -100.0; // when Esc last asked "leave?"; Esc again within a few seconds leaves
	bool bCluePending = false; // /clue asked for the journal, to read the clue out when it comes
	double StartedAt = 0.0;
	bool bChatOpen = false;
	double ChatClosedAt = 0.0;
	float StatusTimer = 0.f;

	// The header: the square being asked about ("52.03,4.78"), what the server called it, and when to ask.
	FString WhereKey;
	FString WhereName;
	FString WhereCountry;
	double WhereAskAt = 0.0; // 0: nothing waiting to be asked
	double WhereLat = 0.0;
	double WhereLon = 0.0;
};
