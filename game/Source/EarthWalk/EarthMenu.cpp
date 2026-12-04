#include "EarthMenu.h"

#include "EarthWalkHUD.h"
#include "EarthWalkSettings.h"
#include "Engine/Texture2D.h"
#include "HttpModule.h"
#include "IImageWrapper.h"
#include "IImageWrapperModule.h"
#include "Interfaces/IHttpRequest.h"
#include "Interfaces/IHttpResponse.h"
#include "Modules/ModuleManager.h"
#include "Styling/CoreStyle.h"
#include "TextureResource.h"
#include "Widgets/Images/SImage.h"
#include "Widgets/Input/SButton.h"
#include "Widgets/Input/SEditableTextBox.h"
#include "Widgets/Layout/SBorder.h"
#include "Widgets/Layout/SBox.h"
#include "Widgets/Layout/SScrollBox.h"
#include "Widgets/Layout/SWrapBox.h"
#include "Widgets/SBoxPanel.h"
#include "Widgets/SOverlay.h"
#include "Widgets/Text/STextBlock.h"

namespace
{
	const FLinearColor PanelColor(FColor(22, 28, 38, 240));
	const FLinearColor DimColor(1.f, 1.f, 1.f, 0.62f);
	const FLinearColor KeyInk(FColor(38, 34, 31));
	const FLinearColor GoldColor(FColor(245, 197, 24));
	const FLinearColor PaperInk(FColor(38, 34, 31));
	const FLinearColor PaperDim(FColor(38, 34, 31, 150));
	const FLinearColor PaperName(FColor(138, 79, 45));

	// Everything a player can do, in the order the menu shows it. A new thing to do is one line here
	// (and, when it is not a chat command already, a few in AEarthWalkHUD::MenuAction).
	const FEarthAction Table[] = {
		{ TEXT("goto"), TEXT("Go somewhere"), TEXT("Go to a place..."), TEXT("Anywhere on Earth: a town, a street, a famous place."), TEXT(""), TEXT("goto"), TEXT("Where to?"), TEXT("Sydney Opera House"), TEXT("Go to...") },
		{ TEXT("worldmap"), TEXT("Go somewhere"), TEXT("The world map..."), TEXT("A map of the whole world to look round. Click where you want to go, and a taxi comes for you."), TEXT("N"), TEXT(""), TEXT(""), TEXT(""), TEXT("") },
		{ TEXT("shows"), TEXT("Go somewhere"), TEXT("Show me..."), TEXT("A list of things to see and do, and straight to the one you pick."), TEXT("G"), TEXT(""), TEXT(""), TEXT(""), TEXT("Show me") },
		{ TEXT("join"), TEXT("Go somewhere"), TEXT("Go to a friend..."), TEXT("Lands you beside somebody in your room."), TEXT(""), TEXT("join"), TEXT("Who do you want to go to?"), TEXT("their name"), TEXT("") },
		{ TEXT("who"), TEXT("Go somewhere"), TEXT("Who is here?"), TEXT("Lists everybody in your room and how far off they are."), TEXT(""), TEXT("who"), TEXT(""), TEXT(""), TEXT("") },
		{ TEXT("where"), TEXT("Go somewhere"), TEXT("Where am I?"), TEXT("Says where on Earth you are standing."), TEXT(""), TEXT("where"), TEXT(""), TEXT(""), TEXT("") },
		{ TEXT("house"), TEXT("Go somewhere"), TEXT("Find a house to go into"), TEXT("Says where the nearest front door that opens is."), TEXT(""), TEXT("house"), TEXT(""), TEXT(""), TEXT("") },
		{ TEXT("fly"), TEXT("Go somewhere"), TEXT("Fly, or land"), TEXT("Up into the air and down again."), TEXT("F"), TEXT("fly"), TEXT(""), TEXT(""), TEXT("") },

		{ TEXT("ride"), TEXT("Ride and drive"), TEXT("Hop on, or hop off"), TEXT("The nearest animal, car, tractor, boat or train. At a door with a COME IN sign, go in."), TEXT("E"), TEXT(""), TEXT(""), TEXT(""), TEXT("Ride") },
		{ TEXT("above"), TEXT("Ride and drive"), TEXT("Change the view"), TEXT("While you ride or are carried: from above and behind, from high over the rooftops, from the roadside as you go by, then your seat."), TEXT("V"), TEXT(""), TEXT(""), TEXT(""), TEXT("") },
		{ TEXT("slower"), TEXT("Ride and drive"), TEXT("Drive slower"), TEXT("While a taxi or your car drives you somewhere: a step slower, down to a crawl."), TEXT("1"), TEXT(""), TEXT(""), TEXT(""), TEXT("") },
		{ TEXT("faster"), TEXT("Ride and drive"), TEXT("Drive faster"), TEXT("While a taxi or your car drives you somewhere: a step faster, up to really fast. In the middle it keeps to each road's own speed."), TEXT("2"), TEXT(""), TEXT(""), TEXT(""), TEXT("") },
		{ TEXT("car"), TEXT("Ride and drive"), TEXT("Call my car"), TEXT("Your own car drives to where you are."), TEXT("C"), TEXT("car"), TEXT(""), TEXT(""), TEXT("My car") },
		{ TEXT("caraway"), TEXT("Ride and drive"), TEXT("Send my car away"), TEXT("It goes back to wherever it waits."), TEXT(""), TEXT("car away"), TEXT(""), TEXT(""), TEXT("") },
		{ TEXT("taketo"), TEXT("Ride and drive"), TEXT("Take me to..."), TEXT("On an animal or in a car: tell it where, and it carries you there by itself."), TEXT(""), TEXT(""), TEXT("Where should it take you?"), TEXT("the beach"), TEXT("") },
		{ TEXT("taxi"), TEXT("Ride and drive"), TEXT("Call a taxi..."), TEXT("It comes to you and drives you there. Press E beside it to get in."), TEXT("X"), TEXT("taxi"), TEXT("Where should the taxi take you?"), TEXT("the beach"), TEXT("Taxi...") },

		{ TEXT("talk"), TEXT("Talk"), TEXT("Talk to what is nearest"), TEXT("Animals, cars, trains, trees and houses all answer. Tell one what to do: follow me, stay, take me to the beach."), TEXT("T"), TEXT(""), TEXT(""), TEXT(""), TEXT("Talk") },
		{ TEXT("guide"), TEXT("Talk"), TEXT("Ask the guide..."), TEXT("Ask in plain words where you are, what is near, or how to get somewhere. The answer comes with buttons that take you there."), TEXT("Q"), TEXT("guide"), TEXT("What would you like to know?"), TEXT("where is the nearest station?"), TEXT("") },
		{ TEXT("chat"), TEXT("Talk"), TEXT("Chat with people"), TEXT("Everybody in your room reads what you type."), TEXT("Enter"), TEXT(""), TEXT(""), TEXT(""), TEXT("") },

		{ TEXT("passport"), TEXT("Play"), TEXT("My passport"), TEXT("Today's tasks, treasure hunts, expeditions, coins, hats, riddles and everywhere you have been."), TEXT("P"), TEXT(""), TEXT(""), TEXT(""), TEXT("Passport") },
		{ TEXT("race"), TEXT("Play"), TEXT("A race"), TEXT("Sets a race up along the roads here, joins a friend's, or starts yours."), TEXT("R"), TEXT(""), TEXT(""), TEXT(""), TEXT("") },
		{ TEXT("racestop"), TEXT("Play"), TEXT("Leave the race"), TEXT("Leaves it, or ends your own."), TEXT(""), TEXT("race stop"), TEXT(""), TEXT(""), TEXT("") },
		{ TEXT("clue"), TEXT("Play"), TEXT("Hear the clue again"), TEXT("The clue of the treasure hunt you are on."), TEXT(""), TEXT("clue"), TEXT(""), TEXT(""), TEXT("") },
		{ TEXT("tricks"), TEXT("Play"), TEXT("My companion's tricks"), TEXT("Teach the companion at your side its next trick, and have it do the ones it knows."), TEXT("K"), TEXT(""), TEXT(""), TEXT(""), TEXT("") },
		{ TEXT("agility"), TEXT("Play"), TEXT("An agility course"), TEXT("Nine obstacles in a ring before you, for you and your companion. R starts it."), TEXT(""), TEXT("agility"), TEXT(""), TEXT(""), TEXT("") },
		{ TEXT("tag"), TEXT("Play"), TEXT("A game of tag"), TEXT("Sets one up where you stand. Friends press R to join, and you press R to start. It takes two."), TEXT(""), TEXT("tag"), TEXT(""), TEXT(""), TEXT("") },
		{ TEXT("hide"), TEXT("Play"), TEXT("Hide and seek"), TEXT("Sets one up where you stand, the same way as tag."), TEXT(""), TEXT("hide"), TEXT(""), TEXT(""), TEXT("") },
		{ TEXT("herd"), TEXT("Play"), TEXT("A round-up"), TEXT("A pen appears where you stand. T beside an animal has it follow you: walk it into the pen."), TEXT(""), TEXT("herd"), TEXT(""), TEXT(""), TEXT("") },
		{ TEXT("playstop"), TEXT("Play"), TEXT("Leave the game"), TEXT("Leaves the tag, the hide and seek or the round-up, or ends your own."), TEXT(""), TEXT("tag stop"), TEXT(""), TEXT(""), TEXT("") },

		{ TEXT("animal"), TEXT("Me"), TEXT("Change my animal..."), TEXT("Six to pick from by their pictures: fox, bear, rabbit, cat, owl or frog."), TEXT(""), TEXT("animal"), TEXT(""), TEXT(""), TEXT("My animal") },
		{ TEXT("name"), TEXT("Me"), TEXT("Change my name..."), TEXT("What other people see over your head."), TEXT(""), TEXT("name"), TEXT("What should people call you?"), TEXT("your name"), TEXT("") },
		{ TEXT("home"), TEXT("Me"), TEXT("Make this my home"), TEXT("You start here next time (when you are signed in)."), TEXT(""), TEXT("home"), TEXT(""), TEXT(""), TEXT("") },
		{ TEXT("room"), TEXT("Me"), TEXT("Change room..."), TEXT("People in the same room see each other. It lists the rooms with people in them: click one, or type a name."), TEXT(""), TEXT("room"), TEXT("Which room?"), TEXT("family"), TEXT("") },
		{ TEXT("login"), TEXT("Me"), TEXT("Sign in with Google"), TEXT("Opens your browser. Keeps your passport, coins and home."), TEXT(""), TEXT("login"), TEXT(""), TEXT(""), TEXT("") },
		{ TEXT("myhouse"), TEXT("Me"), TEXT("My house"), TEXT("Inside a house nobody lives in, makes it yours. Inside your own, the furniture, paint and garden. Anywhere else, takes you home."), TEXT("H"), TEXT(""), TEXT(""), TEXT(""), TEXT("") },
		{ TEXT("lunch"), TEXT("Me"), TEXT("My lunch box"), TEXT("Your five hearts and the food you carry. Beside a real shop or café, what it sells."), TEXT("B"), TEXT(""), TEXT(""), TEXT(""), TEXT("") },
		{ TEXT("invite"), TEXT("Me"), TEXT("Invite somebody"), TEXT("Copies a link to send to them: how to join, and into your room."), TEXT(""), TEXT("invite"), TEXT(""), TEXT(""), TEXT("") },

		{ TEXT("look"), TEXT("The game"), TEXT("Switch the look"), TEXT("Between the painted look and the flat cartoon look."), TEXT(""), TEXT(""), TEXT(""), TEXT(""), TEXT("") },
		{ TEXT("lines"), TEXT("The game"), TEXT("The drawn lines: on, or off"), TEXT("The ink line round everything. Off is easier on a slow computer."), TEXT(""), TEXT(""), TEXT(""), TEXT(""), TEXT("") },
		{ TEXT("sound"), TEXT("The game"), TEXT("Sounds on, or off"), TEXT("The animals' voices, car horns and train whistles."), TEXT(""), TEXT(""), TEXT(""), TEXT(""), TEXT("") },
		{ TEXT("daytime"), TEXT("The game"), TEXT("The real time of day, or always daytime"), TEXT("The real sun and moon over wherever you are, with a bright night. Or a fine day whatever the hour."), TEXT(""), TEXT(""), TEXT(""), TEXT(""), TEXT("") },
		{ TEXT("weather"), TEXT("The game"), TEXT("The real weather, or a fine day"), TEXT("The real cloud, rain, snow, fog and wind of wherever you are. Or a fine day whatever the weather."), TEXT(""), TEXT(""), TEXT(""), TEXT(""), TEXT("") },
		{ TEXT("map"), TEXT("The game"), TEXT("The little map: bigger, or hidden"), TEXT("The map in the corner: friends, doors, trains, cars and where you are going."), TEXT("M"), TEXT(""), TEXT(""), TEXT(""), TEXT("") },
		{ TEXT("strip"), TEXT("The game"), TEXT("Buttons on, or off"), TEXT("The row of buttons along the bottom of the screen."), TEXT("Z"), TEXT(""), TEXT(""), TEXT(""), TEXT("") },
		{ TEXT("about"), TEXT("The game"), TEXT("New here? What you can do"), TEXT("Opens a page about what EarthWalk is, and everything there is to explore and do in it."), TEXT(""), TEXT("about"), TEXT(""), TEXT(""), TEXT("") },
		{ TEXT("basics"), TEXT("The game"), TEXT("The basics, step by step"), TEXT("Six short things to try, one at a time: look round, walk, fly, ride, chat and find your way."), TEXT(""), TEXT("basics"), TEXT(""), TEXT(""), TEXT("") },
		{ TEXT("news"), TEXT("The game"), TEXT("What's new"), TEXT("What has been added to EarthWalk lately."), TEXT(""), TEXT(""), TEXT(""), TEXT(""), TEXT("") },
		{ TEXT("help"), TEXT("The game"), TEXT("Every typed command"), TEXT("Lists the slash commands in the chat window, for those who like typing."), TEXT(""), TEXT("help"), TEXT(""), TEXT(""), TEXT("") },
		{ TEXT("suggest"), TEXT("The game"), TEXT("Suggest something..."), TEXT("Tell the people who make EarthWalk what you would like in it."), TEXT(""), TEXT("suggest"), TEXT("What would you like to see in the game?"), TEXT("more animals to ride"), TEXT("") },
		{ TEXT("update"), TEXT("The game"), TEXT("Get the newest version"), TEXT("Says whether a newer EarthWalk is out, and downloads it."), TEXT(""), TEXT("update"), TEXT(""), TEXT(""), TEXT("") },
		{ TEXT("quit"), TEXT("The game"), TEXT("Leave EarthWalk"), TEXT("Where you are is remembered for next time."), TEXT("Esc Esc"), TEXT("quit"), TEXT(""), TEXT(""), TEXT("") },
	};

	TSharedRef<STextBlock> Line(const FString& Text, const TCHAR* Face, int32 Size, const FLinearColor& Color, float Wrap = 0.f)
	{
		return SNew(STextBlock)
			.Font(FCoreStyle::GetDefaultFontStyle(Face, Size))
			.ColorAndOpacity(Color)
			.WrapTextAt(Wrap)
			.Text(FText::FromString(Text));
	}

	// The six animals a player can be: the same six, in the same order and colours, as ANIMALS in
	// server/public/js/avatars.js.
	struct FAnimalCard
	{
		const TCHAR* Id;
		const TCHAR* Label;
		uint32 Coat;
		uint32 Front;
	};
	// (All on one line: server/test/menu.test.ts reads every line of this file that begins with a brace and a TEXT as a row of the menu.)
	const FAnimalCard Six[] = { { TEXT("fox"), TEXT("Fox"), 0xd9682b, 0xf4ede2 }, { TEXT("bear"), TEXT("Bear"), 0x7a5234, 0xb08a63 }, { TEXT("rabbit"), TEXT("Rabbit"), 0xe6e0d6, 0xffffff }, { TEXT("cat"), TEXT("Cat"), 0x5d6270, 0xc9ccd4 }, { TEXT("owl"), TEXT("Owl"), 0x8a6b4a, 0xd9c7a8 }, { TEXT("frog"), TEXT("Frog"), 0x5fae4e, 0xd8e8a8 } };

	// Their pictures are the server's (/img/animals/fox.png: the figures as the browser game draws them),
	// fetched the first time the cards are put up and kept for as long as the game runs. Until one has
	// come, or if it never does, its card shows the two colours of its coat.
	TMap<FString, TSharedPtr<FSlateBrush>> AnimalPictures;
	TSet<FString> AnimalsAsked;

	void FetchAnimalPictures()
	{
		for (const FAnimalCard& Animal : Six)
		{
			const FString Id = Animal.Id;
			if (AnimalPictures.Contains(Id) || AnimalsAsked.Contains(Id))
			{
				continue;
			}
			AnimalsAsked.Add(Id);
			const TSharedRef<IHttpRequest, ESPMode::ThreadSafe> Request = FHttpModule::Get().CreateRequest();
			Request->SetURL(FString::Printf(TEXT("%s/img/animals/%s.png"), *FEarthWalkConfig::ServerUrl(), *Id));
			Request->SetVerb(TEXT("GET"));
			Request->SetTimeout(25.f);
			Request->OnProcessRequestComplete().BindLambda([Id](FHttpRequestPtr, FHttpResponsePtr Response, bool bConnected)
			{
				AnimalsAsked.Remove(Id); // asked for again the next time the cards go up, if it did not come
				UTexture2D* Texture = nullptr;
				if (bConnected && Response.IsValid() && Response->GetResponseCode() == 200)
				{
					const TArray<uint8>& Data = Response->GetContent();
					IImageWrapperModule& Module = FModuleManager::LoadModuleChecked<IImageWrapperModule>(TEXT("ImageWrapper"));
					const TSharedPtr<IImageWrapper> Png = Module.CreateImageWrapper(EImageFormat::PNG);
					TArray64<uint8> Raw;
					if (Png.IsValid() && Png->SetCompressed(Data.GetData(), Data.Num()) && Png->GetRaw(ERGBFormat::BGRA, 8, Raw))
					{
						const int32 W = Png->GetWidth(), H = Png->GetHeight();
						if (W > 0 && H > 0 && W <= 1024 && H <= 1024 && Raw.Num() == int64(W) * H * 4)
						{
							Texture = UTexture2D::CreateTransient(W, H, PF_B8G8R8A8);
							if (Texture && Texture->GetPlatformData() && Texture->GetPlatformData()->Mips.Num() > 0)
							{
								Texture->SRGB = true;
								Texture->Filter = TF_Bilinear;
								Texture->AddressX = TA_Clamp;
								Texture->AddressY = TA_Clamp;
								FTexture2DMipMap& Mip = Texture->GetPlatformData()->Mips[0];
								void* Pixels = Mip.BulkData.Lock(LOCK_READ_WRITE);
								FMemory::Memcpy(Pixels, Raw.GetData(), Raw.Num());
								Mip.BulkData.Unlock();
								Texture->UpdateResource();
							}
						}
					}
				}
				if (!Texture)
				{
					UE_LOG(LogTemp, Display, TEXT("EarthWalk: animals: no picture of the %s (%d)"), *Id, Response.IsValid() ? Response->GetResponseCode() : 0);
					return;
				}
				Texture->AddToRoot(); // six small pictures, kept for good
				const TSharedPtr<FSlateBrush> Brush = MakeShared<FSlateBrush>();
				Brush->SetResourceObject(Texture);
				Brush->ImageSize = FVector2D(Texture->GetSizeX(), Texture->GetSizeY());
				Brush->DrawAs = ESlateBrushDrawType::Image;
				AnimalPictures.Add(Id, Brush);
				UE_LOG(LogTemp, Display, TEXT("EarthWalk: animals: the picture of the %s has come (%d by %d)"), *Id, Texture->GetSizeX(), Texture->GetSizeY());
			});
			Request->ProcessRequest();
		}
	}
}

int32 EarthMenu::AnimalCount()
{
	return UE_ARRAY_COUNT(Six);
}

FString EarthMenu::AnimalId(int32 Index)
{
	return Index >= 0 && Index < UE_ARRAY_COUNT(Six) ? FString(Six[Index].Id) : FString();
}

TConstArrayView<FEarthAction> EarthMenu::Actions()
{
	return TConstArrayView<FEarthAction>(Table, UE_ARRAY_COUNT(Table));
}

const FEarthAction* EarthMenu::Find(const FString& Id)
{
	for (const FEarthAction& Action : Table)
	{
		if (Id == Action.Id)
		{
			return &Action;
		}
	}
	return nullptr;
}

TSharedRef<SWidget> SEarthMenu::ActionButton(const FEarthAction& Action, bool bOnStrip)
{
	const TWeakObjectPtr<AEarthWalkHUD> Hud = Owner;
	const FString Id = Action.Id;
	const FString Key = Action.Key;
	// The key that does it, on a yellow cap like a key of the keyboard; nothing where there is none.
	const TSharedRef<SWidget> Cap = Key.IsEmpty() ? StaticCastSharedRef<SWidget>(SNew(SBox)) : StaticCastSharedRef<SWidget>(
		SNew(SBorder)
		.BorderImage(&KeyBrush)
		.BorderBackgroundColor(FLinearColor::White)
		.Padding(FMargin(6.f, 1.f, 6.f, 2.f))
		[
			Line(Key, TEXT("Bold"), bOnStrip ? 10 : 11, KeyInk)
		]);
	const TSharedRef<SWidget> Body = bOnStrip
		? StaticCastSharedRef<SWidget>(
			SNew(SHorizontalBox)
			+ SHorizontalBox::Slot().AutoWidth().VAlign(VAlign_Center).Padding(0.f, 0.f, Key.IsEmpty() ? 0.f : 7.f, 0.f)[Cap]
			+ SHorizontalBox::Slot().AutoWidth().VAlign(VAlign_Center)[Line(Action.Strip, TEXT("Bold"), 12, FLinearColor::White)])
		: StaticCastSharedRef<SWidget>(
			SNew(SHorizontalBox)
			+ SHorizontalBox::Slot().FillWidth(1.f)
			[
				SNew(SVerticalBox)
				+ SVerticalBox::Slot().AutoHeight()[Line(Action.Title, TEXT("Bold"), 13, FLinearColor::White)]
				+ SVerticalBox::Slot().AutoHeight()[Line(Action.About, TEXT("Regular"), 10, DimColor, 300.f)]
			]
			+ SHorizontalBox::Slot().AutoWidth().VAlign(VAlign_Center).Padding(8.f, 0.f, 0.f, 0.f)[Cap]);
	return SNew(SButton)
		.IsFocusable(false) // a click must not take the keyboard from the game
		.ButtonStyle(bOnStrip ? &StripButton : &RowButton)
		.ContentPadding(bOnStrip ? FMargin(11.f, 6.f) : FMargin(10.f, 6.f))
		.OnClicked_Lambda([Hud, Id]()
		{
			if (AEarthWalkHUD* Screen = Hud.Get())
			{
				Screen->MenuAction(Id);
			}
			return FReply::Handled();
		})
		[
			Body
		];
}

void SEarthMenu::Construct(const FArguments&, AEarthWalkHUD* InOwner)
{
	Owner = InOwner;

	// The strip: the menu itself first, then the few things done most.
	const TSharedRef<SHorizontalBox> Buttons = SNew(SHorizontalBox);
	const TWeakObjectPtr<AEarthWalkHUD> Hud = Owner;
	Buttons->AddSlot().AutoWidth().Padding(0.f, 0.f, 6.f, 0.f)
	[
		SNew(SButton)
		.IsFocusable(false)
		.ButtonStyle(&StripButton)
		.ContentPadding(FMargin(11.f, 6.f))
		.OnClicked_Lambda([Hud]()
		{
			if (AEarthWalkHUD* Screen = Hud.Get())
			{
				Screen->ToggleMenu();
			}
			return FReply::Handled();
		})
		[
			SNew(SHorizontalBox)
			+ SHorizontalBox::Slot().AutoWidth().VAlign(VAlign_Center).Padding(0.f, 0.f, 7.f, 0.f)
			[
				SNew(SBorder).BorderImage(&KeyBrush).BorderBackgroundColor(FLinearColor::White).Padding(FMargin(6.f, 1.f, 6.f, 2.f))
				[
					Line(TEXT("Tab"), TEXT("Bold"), 10, KeyInk)
				]
			]
			+ SHorizontalBox::Slot().AutoWidth().VAlign(VAlign_Center)[Line(TEXT("Everything"), TEXT("Bold"), 12, FLinearColor::White)]
		]
	];
	for (const FEarthAction& Action : Table)
	{
		if (Action.Strip[0])
		{
			Buttons->AddSlot().AutoWidth().Padding(0.f, 0.f, 6.f, 0.f)[ActionButton(Action, true)];
		}
	}
	Strip = Buttons;

	// The menu: a box for each group, two across.
	const TSharedRef<SWrapBox> Groups = SNew(SWrapBox).UseAllottedSize(true).InnerSlotPadding(FVector2D(16.0, 12.0));
	FString Group;
	TSharedPtr<SVerticalBox> Column;
	for (const FEarthAction& Action : Table)
	{
		if (Group != Action.Group)
		{
			Group = Action.Group;
			Groups->AddSlot()
			[
				SNew(SBox).WidthOverride(402.f)
				[
					SAssignNew(Column, SVerticalBox)
					+ SVerticalBox::Slot().AutoHeight().Padding(2.f, 0.f, 0.f, 4.f)[Line(Group.ToUpper(), TEXT("Bold"), 11, GoldColor)]
				]
			];
		}
		Column->AddSlot().AutoHeight().Padding(0.f, 0.f, 0.f, 4.f)[ActionButton(Action, false)];
	}

	ChildSlot
	[
		SNew(SOverlay)
		+ SOverlay::Slot().HAlign(HAlign_Right).VAlign(VAlign_Bottom).Padding(0.f, 0.f, 10.f, 40.f)
		[
			Buttons
		]
		+ SOverlay::Slot().HAlign(HAlign_Center).VAlign(VAlign_Center)
		[
			SAssignNew(MenuPanel, SBorder)
			.BorderImage(&PanelBrush)
			.BorderBackgroundColor(PanelColor)
			.Padding(FMargin(26.f, 18.f, 26.f, 20.f))
			.Visibility(EVisibility::Collapsed)
			[
				SNew(SBox).WidthOverride(852.f).MaxDesiredHeight(660.f) // two groups across, and room for the bar that scrolls
				[
					SNew(SScrollBox)
					+ SScrollBox::Slot()
					[
						SNew(SHorizontalBox)
						+ SHorizontalBox::Slot().FillWidth(1.f)[Line(TEXT("What would you like to do?"), TEXT("Bold"), 24, FLinearColor::White)]
						+ SHorizontalBox::Slot().AutoWidth().VAlign(VAlign_Center)[Line(TEXT("Tab or Esc to close"), TEXT("Regular"), 10, DimColor)]
					]
					+ SScrollBox::Slot().Padding(0.f, 2.f, 0.f, 12.f)
					[
						Line(TEXT("Click one. The yellow key beside it does the same thing without this list."), TEXT("Regular"), 12, DimColor)
					]
					+ SScrollBox::Slot()
					[
						Groups
					]
				]
			]
		]
		// What is new since the player was last here.
		+ SOverlay::Slot().HAlign(HAlign_Center).VAlign(VAlign_Center)
		[
			SAssignNew(NewsPanel, SBorder)
			.BorderImage(&PanelBrush)
			.BorderBackgroundColor(PanelColor)
			.Padding(FMargin(28.f, 20.f, 28.f, 20.f))
			.Visibility(EVisibility::Collapsed)
			[
				SNew(SBox).WidthOverride(640.f)
			]
		]
		// The conversation with a thing: a speech bubble at the foot of the screen.
		+ SOverlay::Slot().HAlign(HAlign_Center).VAlign(VAlign_Bottom).Padding(0.f, 0.f, 0.f, 84.f)
		[
			SAssignNew(TalkPanel, SBorder)
			.BorderImage(&TalkBrush)
			.BorderBackgroundColor(FLinearColor::White)
			.Padding(FMargin(20.f, 12.f, 20.f, 14.f))
			.Visibility(EVisibility::Collapsed)
			[
				SNew(SBox).WidthOverride(560.f)
				[
					SNew(SVerticalBox)
					+ SVerticalBox::Slot().AutoHeight()
					[
						SNew(SHorizontalBox)
						+ SHorizontalBox::Slot().FillWidth(1.f)
						[
							SAssignNew(TalkName, STextBlock).Font(FCoreStyle::GetDefaultFontStyle("Bold", 15)).ColorAndOpacity(PaperName)
						]
						+ SHorizontalBox::Slot().AutoWidth().VAlign(VAlign_Center)[Line(TEXT("Esc to finish"), TEXT("Regular"), 10, PaperDim)]
					]
					+ SVerticalBox::Slot().AutoHeight().Padding(0.f, 4.f, 0.f, 0.f)
					[
						SAssignNew(TalkWords, STextBlock).Font(FCoreStyle::GetDefaultFontStyle("Regular", 16)).ColorAndOpacity(PaperInk).WrapTextAt(556.f)
					]
					+ SVerticalBox::Slot().AutoHeight().Padding(0.f, 6.f, 0.f, 0.f)
					[
						SAssignNew(TalkMine, STextBlock).Font(FCoreStyle::GetDefaultFontStyle("Italic", 11)).ColorAndOpacity(PaperDim).WrapTextAt(556.f)
					]
					+ SVerticalBox::Slot().AutoHeight().Padding(0.f, 8.f, 0.f, 0.f)
					[
						SAssignNew(TalkReplies, SWrapBox).UseAllottedSize(true).InnerSlotPadding(FVector2D(6.0, 6.0))
					]
					+ SVerticalBox::Slot().AutoHeight().Padding(0.f, 10.f, 0.f, 0.f)
					[
						SAssignNew(TalkInput, SEditableTextBox)
						.Font(FCoreStyle::GetDefaultFontStyle("Regular", 14))
						.ClearKeyboardFocusOnCommit(false)
						.OnTextCommitted(this, &SEarthMenu::HandleTalked)
					]
				]
			]
		]
		// The question an action asks: where to, who, which.
		+ SOverlay::Slot().HAlign(HAlign_Center).VAlign(VAlign_Top).Padding(0.f, 170.f, 0.f, 0.f)
		[
			SAssignNew(AskPanel, SBorder)
			.BorderImage(&PanelBrush)
			.BorderBackgroundColor(PanelColor)
			.Padding(FMargin(22.f, 16.f, 22.f, 16.f))
			.Visibility(EVisibility::Collapsed)
			[
				SNew(SBox).WidthOverride(540.f)
				[
					SNew(SVerticalBox)
					+ SVerticalBox::Slot().AutoHeight()
					[
						SAssignNew(AskTitle, STextBlock)
						.Font(FCoreStyle::GetDefaultFontStyle("Bold", 18))
						.ColorAndOpacity(FLinearColor::White)
						.WrapTextAt(540.f)
					]
					+ SVerticalBox::Slot().AutoHeight().Padding(0.f, 10.f, 0.f, 8.f)
					[
						SAssignNew(AskInput, SEditableTextBox)
						.Font(FCoreStyle::GetDefaultFontStyle("Regular", 15))
						.ClearKeyboardFocusOnCommit(false)
						.OnTextCommitted(this, &SEarthMenu::HandleAsked)
					]
					+ SVerticalBox::Slot().AutoHeight().Padding(0.f, 0.f, 0.f, 8.f)
					[
						SAssignNew(AskChoices, SWrapBox).UseAllottedSize(true).InnerSlotPadding(FVector2D(6.0, 6.0)).Visibility(EVisibility::Collapsed)
					]
					+ SVerticalBox::Slot().AutoHeight()
					[
						Line(TEXT("Enter to go. Esc to change your mind."), TEXT("Regular"), 11, DimColor)
					]
				]
			]
		]
		// The seeker's blindfold at hide and seek: over the whole screen.
		+ SOverlay::Slot().HAlign(HAlign_Fill).VAlign(VAlign_Fill)
		[
			SAssignNew(BlindPanel, SBorder)
			.BorderImage(&BlindBrush)
			.BorderBackgroundColor(FLinearColor(FColor(14, 18, 28, 255)))
			.HAlign(HAlign_Center)
			.VAlign(VAlign_Center)
			.Visibility(EVisibility::Collapsed)
			[
				SAssignNew(BlindText, STextBlock).Font(FCoreStyle::GetDefaultFontStyle("Bold", 30)).ColorAndOpacity(FLinearColor::White)
			]
		]
		// The choice once a place is found: there at once, or flown there to watch.
		+ SOverlay::Slot().HAlign(HAlign_Center).VAlign(VAlign_Top).Padding(0.f, 170.f, 0.f, 0.f)
		[
			SAssignNew(ChoicePanel, SBorder)
			.BorderImage(&PanelBrush)
			.BorderBackgroundColor(PanelColor)
			.Padding(FMargin(22.f, 16.f, 22.f, 16.f))
			.Visibility(EVisibility::Collapsed)
		]
		// The first steps for somebody new (EarthBasics.h): one thing to try at a time, under the name of the place
		// and under where a stamp just earned is shown for its few seconds.
		+ SOverlay::Slot().HAlign(HAlign_Center).VAlign(VAlign_Top).Padding(0.f, 188.f, 0.f, 0.f)
		[
			SAssignNew(BasicsPanel, SBorder)
			.BorderImage(&BasicsBrush)
			.Padding(FMargin(22.f, 10.f, 22.f, 11.f))
			.Visibility(EVisibility::Collapsed)
		]
		// A newer version is out: a small card at the left, under the player's own bar.
		+ SOverlay::Slot().HAlign(HAlign_Left).VAlign(VAlign_Top).Padding(12.f, 150.f, 0.f, 0.f)
		[
			SAssignNew(UpdatePanel, SBorder)
			.BorderImage(&BasicsBrush)
			.Padding(FMargin(14.f, 10.f, 14.f, 12.f))
			.Visibility(EVisibility::Collapsed)
		]
		// "Change my animal": the six on cards, in the middle of the screen.
		+ SOverlay::Slot().HAlign(HAlign_Center).VAlign(VAlign_Center)
		[
			SAssignNew(AnimalPanel, SBorder)
			.BorderImage(&PanelBrush)
			.BorderBackgroundColor(PanelColor)
			.Padding(FMargin(22.f, 16.f, 22.f, 16.f))
			.Visibility(EVisibility::Collapsed)
		]
	];
	// The pointer passes through to the game everywhere but on a button.
	SetVisibility(EVisibility::SelfHitTestInvisible);
}

void SEarthMenu::ShowMenu(bool bShow)
{
	MenuPanel->SetVisibility(bShow ? EVisibility::Visible : EVisibility::Collapsed);
}

void SEarthMenu::ShowUpdate(bool bShow, const FString& Title, const FString& Sub)
{
	UpdatePanel->SetVisibility(bShow ? EVisibility::Visible : EVisibility::Collapsed);
	if (!bShow)
	{
		return;
	}
	const TWeakObjectPtr<AEarthWalkHUD> Hud = Owner;
	const auto Button = [this, Hud](const FString& Label, const FString& Which, bool bMain)
	{
		return SNew(SButton)
			.IsFocusable(false) // a click must not take the keyboard from the game
			.ButtonStyle(bMain ? &OnButton : &StripButton)
			.ContentPadding(FMargin(12.f, 6.f))
			.OnClicked_Lambda([Hud, Which]()
			{
				if (AEarthWalkHUD* Screen = Hud.Get())
				{
					Screen->UpdateAction(Which);
				}
				return FReply::Handled();
			})
			[
				Line(Label, TEXT("Bold"), 12, FLinearColor::White)
			];
	};
	UpdatePanel->SetContent(
		SNew(SBox).WidthOverride(286.f)
		[
			SNew(SVerticalBox)
			+ SVerticalBox::Slot().AutoHeight()[Line(TEXT("NEW VERSION"), TEXT("Bold"), 10, GoldColor)]
			+ SVerticalBox::Slot().AutoHeight().Padding(0.f, 2.f, 0.f, 0.f)[Line(Title, TEXT("Bold"), 15, FLinearColor::White, 286.f)]
			+ SVerticalBox::Slot().AutoHeight().Padding(0.f, 1.f, 0.f, 9.f)[Line(Sub, TEXT("Regular"), 11, DimColor, 286.f)]
			+ SVerticalBox::Slot().AutoHeight()
			[
				SNew(SHorizontalBox)
				+ SHorizontalBox::Slot().AutoWidth().Padding(0.f, 0.f, 6.f, 0.f)[Button(TEXT("What's in it"), TEXT("news"), false)]
				+ SHorizontalBox::Slot().AutoWidth().Padding(0.f, 0.f, 6.f, 0.f)[Button(TEXT("Download"), TEXT("get"), true)]
				+ SHorizontalBox::Slot().AutoWidth()[Button(TEXT("Later"), TEXT("later"), false)]
			]
		]);
}

void SEarthMenu::ShowNews(bool bShow, const TArray<FEarthNewsEntry>& Entries, const FString& Foot, const FString& Download)
{
	NewsPanel->SetVisibility(bShow ? EVisibility::Visible : EVisibility::Collapsed);
	if (!bShow)
	{
		return;
	}
	// The heading and the button stay put; what is between them scrolls when there is a lot of it.
	const TSharedRef<SScrollBox> Body = SNew(SScrollBox);
	for (const FEarthNewsEntry& Entry : Entries)
	{
		// A release that is all in the other game says so once, under its title, not on every line.
		bool bAllElsewhere = Entry.Items.Num() > 0;
		for (const TPair<FString, FString>& Item : Entry.Items)
		{
			bAllElsewhere = bAllElsewhere && !Item.Value.IsEmpty() && Item.Value == Entry.Items[0].Value;
		}
		Body->AddSlot().Padding(0.f, 12.f, 0.f, 4.f)
		[
			SNew(SHorizontalBox)
			+ SHorizontalBox::Slot().FillWidth(1.f)[Line(Entry.Title, TEXT("Bold"), 16, GoldColor, 540.f)]
			+ SHorizontalBox::Slot().AutoWidth().VAlign(VAlign_Bottom).Padding(0.f, 0.f, 14.f, 0.f)[Line(Entry.Version, TEXT("Regular"), 10, DimColor)]
		];
		if (bAllElsewhere)
		{
			Body->AddSlot().Padding(0.f, 0.f, 0.f, 4.f)[Line(Entry.Items[0].Value, TEXT("Italic"), 11, DimColor, 600.f)];
		}
		for (const TPair<FString, FString>& Item : Entry.Items)
		{
			const TSharedRef<SVerticalBox> Words = SNew(SVerticalBox)
				+ SVerticalBox::Slot().AutoHeight()[Line(Item.Key, TEXT("Regular"), 13, FLinearColor::White, 590.f)];
			if (!Item.Value.IsEmpty() && !bAllElsewhere)
			{
				Words->AddSlot().AutoHeight()[Line(Item.Value, TEXT("Italic"), 10, DimColor, 590.f)];
			}
			Body->AddSlot().Padding(0.f, 3.f, 0.f, 3.f)
			[
				SNew(SHorizontalBox)
				+ SHorizontalBox::Slot().AutoWidth().Padding(4.f, 0.f, 10.f, 0.f)[Line(TEXT("\u2022"), TEXT("Bold"), 13, GoldColor)]
				+ SHorizontalBox::Slot().FillWidth(1.f)[Words]
			];
		}
	}
	const TWeakObjectPtr<AEarthWalkHUD> Hud = Owner;
	NewsPanel->SetContent(
		SNew(SBox).WidthOverride(640.f)
		[
			SNew(SVerticalBox)
			+ SVerticalBox::Slot().AutoHeight()
			[
				SNew(SHorizontalBox)
				+ SHorizontalBox::Slot().FillWidth(1.f)[Line(TEXT("What's new"), TEXT("Bold"), 26, FLinearColor::White)]
				+ SHorizontalBox::Slot().AutoWidth().VAlign(VAlign_Center)[Line(TEXT("Esc to close"), TEXT("Regular"), 10, DimColor)]
			]
			+ SVerticalBox::Slot().AutoHeight()
			[
				SNew(SBox).MaxDesiredHeight(430.f)
				[
					Body
				]
			]
			+ SVerticalBox::Slot().AutoHeight().Padding(0.f, 14.f, 0.f, 0.f)
			[
				SNew(SHorizontalBox)
				+ SHorizontalBox::Slot().FillWidth(1.f).VAlign(VAlign_Center).Padding(0.f, 0.f, 16.f, 0.f)[Line(Foot, TEXT("Italic"), 11, DimColor, Download.IsEmpty() ? 480.f : 330.f)]
				// The newer version itself, when there is one to be had.
				+ SHorizontalBox::Slot().AutoWidth().VAlign(VAlign_Center).Padding(0.f, 0.f, 8.f, 0.f)
				[
					SNew(SButton)
					.IsFocusable(false)
					.ButtonStyle(&OnButton)
					.ContentPadding(FMargin(18.f, 8.f))
					.Visibility(Download.IsEmpty() ? EVisibility::Collapsed : EVisibility::Visible)
					.OnClicked_Lambda([Hud]()
					{
						if (AEarthWalkHUD* Screen = Hud.Get())
						{
							Screen->UpdateAction(TEXT("get"));
						}
						return FReply::Handled();
					})
					[
						Line(Download, TEXT("Bold"), 14, FLinearColor::White)
					]
				]
				+ SHorizontalBox::Slot().AutoWidth().VAlign(VAlign_Center)
				[
					SNew(SButton)
					.IsFocusable(false)
					.ButtonStyle(&StripButton)
					.ContentPadding(FMargin(22.f, 8.f))
					.OnClicked_Lambda([Hud]()
					{
						if (AEarthWalkHUD* Screen = Hud.Get())
						{
							Screen->CloseNews();
						}
						return FReply::Handled();
					})
					[
						Line(TEXT("Got it"), TEXT("Bold"), 14, FLinearColor::White)
					]
				]
			]
		]);
}

void SEarthMenu::ShowChoice(bool bShow, const FString& Title, const FString& Sub, const FString& FlyAbout)
{
	ChoicePanel->SetVisibility(bShow ? EVisibility::Visible : EVisibility::Collapsed);
	if (!bShow)
	{
		return;
	}
	const TWeakObjectPtr<AEarthWalkHUD> Hud = Owner;
	const auto Option = [this, Hud](int32 Which, const FString& Key, const FString& Label, const FString& About)
	{
		return SNew(SButton)
			.IsFocusable(false)
			.ButtonStyle(&RowButton)
			.ContentPadding(FMargin(14.f, 10.f))
			.OnClicked_Lambda([Hud, Which]()
			{
				if (AEarthWalkHUD* Screen = Hud.Get())
				{
					Screen->ChoiceDone(Which);
				}
				return FReply::Handled();
			})
			[
				SNew(SHorizontalBox)
				+ SHorizontalBox::Slot().AutoWidth().VAlign(VAlign_Center).Padding(0.f, 0.f, 12.f, 0.f)
				[
					SNew(SBox).MinDesiredWidth(52.f).HAlign(HAlign_Center)
					[
						SNew(SBorder).BorderImage(&KeyBrush).BorderBackgroundColor(FLinearColor::White).Padding(FMargin(7.f, 2.f))
						[
							Line(Key, TEXT("Bold"), 11, FLinearColor(FColor(38, 34, 31)))
						]
					]
				]
				+ SHorizontalBox::Slot().FillWidth(1.f)
				[
					SNew(SVerticalBox)
					+ SVerticalBox::Slot().AutoHeight()[Line(Label, TEXT("Bold"), 16, FLinearColor::White)]
					+ SVerticalBox::Slot().AutoHeight()[Line(About, TEXT("Regular"), 11, DimColor, 440.f)]
				]
			];
	};
	ChoicePanel->SetContent(
		SNew(SBox).WidthOverride(540.f)
		[
			SNew(SVerticalBox)
			+ SVerticalBox::Slot().AutoHeight()[Line(Title, TEXT("Bold"), 20, FLinearColor::White, 540.f)]
			+ SVerticalBox::Slot().AutoHeight().Padding(0.f, 2.f, 0.f, 12.f)[Line(Sub, TEXT("Regular"), 13, DimColor, 540.f)]
			+ SVerticalBox::Slot().AutoHeight().Padding(0.f, 0.f, 0.f, 8.f)[Option(0, TEXT("Enter"), TEXT("Go there now"), TEXT("You land there at once."))]
			+ SVerticalBox::Slot().AutoHeight().Padding(0.f, 0.f, 0.f, 10.f)[Option(1, TEXT("F"), TEXT("Fly there and watch"), FlyAbout)]
			+ SVerticalBox::Slot().AutoHeight()[Line(TEXT("Click one, or press its yellow key. Esc to change your mind."), TEXT("Regular"), 11, DimColor)]
		]);
}

void SEarthMenu::ShowBasics(bool bShow, const FString& Count, const FString& Text, const FString& Foot)
{
	// (It never takes a click: the world under it is still the player's.)
	bBasicsShown = bShow;
	BasicsPanel->SetVisibility(bShow && !bBasicsCovered ? EVisibility::HitTestInvisible : EVisibility::Collapsed);
	if (!bShow)
	{
		return;
	}
	const auto Centred = [](const FString& Words, const TCHAR* Face, int32 Size, const FLinearColor& Color)
	{
		const TSharedRef<STextBlock> Block = Line(Words, Face, Size, Color, 500.f);
		Block->SetJustification(ETextJustify::Center);
		return Block;
	};
	const TSharedRef<SVerticalBox> Lines = SNew(SVerticalBox);
	if (!Count.IsEmpty())
	{
		Lines->AddSlot().AutoHeight().HAlign(HAlign_Center)[Centred(Count.ToUpper(), TEXT("Bold"), 11, GoldColor)];
	}
	Lines->AddSlot().AutoHeight().HAlign(HAlign_Center).Padding(0.f, 3.f, 0.f, 4.f)[Centred(Text, TEXT("Bold"), 16, FLinearColor::White)];
	Lines->AddSlot().AutoHeight().HAlign(HAlign_Center)[Centred(Foot, TEXT("Regular"), 11, DimColor)];
	BasicsPanel->SetContent(SNew(SBox).WidthOverride(500.f)[Lines]);
}

void SEarthMenu::CoverBasics(bool bCover)
{
	bBasicsCovered = bCover;
	BasicsPanel->SetVisibility(bBasicsShown && !bCover ? EVisibility::HitTestInvisible : EVisibility::Collapsed);
}

void SEarthMenu::ShowAnimals(bool bShow, const FString& Mine, bool bFirst)
{
	AnimalPanel->SetVisibility(bShow ? EVisibility::Visible : EVisibility::Collapsed);
	if (!bShow)
	{
		return;
	}
	FetchAnimalPictures();
	const TWeakObjectPtr<AEarthWalkHUD> Hud = Owner;
	const auto Paint = [](uint32 Hex) { return FLinearColor::FromSRGBColor(FColor((Hex >> 16) & 0xff, (Hex >> 8) & 0xff, Hex & 0xff)); };
	// Three across, two rows.
	const TSharedRef<SVerticalBox> Rows = SNew(SVerticalBox);
	TSharedPtr<SHorizontalBox> Row;
	for (int32 i = 0; i < UE_ARRAY_COUNT(Six); ++i)
	{
		const FAnimalCard& Animal = Six[i];
		const FString Id = Animal.Id;
		const bool bOn = Mine == Id;
		if (i % 3 == 0)
		{
			Rows->AddSlot().AutoHeight().Padding(0.f, 0.f, 0.f, 8.f)[SAssignNew(Row, SHorizontalBox)];
		}
		Row->AddSlot().AutoWidth().Padding(i % 3 ? 8.f : 0.f, 0.f, 0.f, 0.f)
		[
			SNew(SBox).WidthOverride(174.f)
			[
				SNew(SButton)
				.IsFocusable(false)
				.ButtonStyle(bOn ? &OnButton : &RowButton)
				.ContentPadding(FMargin(10.f, 8.f, 10.f, 9.f))
				.OnClicked_Lambda([Hud, Id]()
				{
					if (AEarthWalkHUD* Screen = Hud.Get())
					{
						Screen->AnimalDone(Id);
					}
					return FReply::Handled();
				})
				[
					SNew(SVerticalBox)
					+ SVerticalBox::Slot().AutoHeight().HAlign(HAlign_Center)
					[
						SNew(SBox).WidthOverride(120.f).HeightOverride(152.f)
						[
							SNew(SOverlay)
							// Its coat, with the paler colour of its front let into it, until its picture has come.
							+ SOverlay::Slot().HAlign(HAlign_Center).VAlign(VAlign_Center)
							[
								SNew(SBox).WidthOverride(72.f).HeightOverride(52.f)
								.Visibility_Lambda([Id]() { return AnimalPictures.Contains(Id) ? EVisibility::Collapsed : EVisibility::HitTestInvisible; })
								[
									SNew(SBorder).BorderImage(&PanelBrush).BorderBackgroundColor(Paint(Animal.Coat)).Padding(FMargin(20.f, 20.f, 20.f, 0.f))
									[
										SNew(SBorder).BorderImage(&PanelBrush).BorderBackgroundColor(Paint(Animal.Front))
									]
								]
							]
							+ SOverlay::Slot()
							[
								SNew(SImage)
								.Visibility(EVisibility::HitTestInvisible)
								.Image_Lambda([Id]() -> const FSlateBrush*
								{
									const TSharedPtr<FSlateBrush>* Picture = AnimalPictures.Find(Id);
									return Picture ? Picture->Get() : FCoreStyle::Get().GetBrush("NoBrush");
								})
							]
						]
					]
					+ SVerticalBox::Slot().AutoHeight().Padding(0.f, 4.f, 0.f, 0.f)
					[
						SNew(SHorizontalBox)
						+ SHorizontalBox::Slot().AutoWidth().VAlign(VAlign_Top).Padding(0.f, 2.f, 8.f, 0.f)
						[
							SNew(SBorder).BorderImage(&KeyBrush).BorderBackgroundColor(FLinearColor::White).Padding(FMargin(7.f, 1.f, 7.f, 2.f))
							[
								Line(FString::FromInt(i + 1), TEXT("Bold"), 11, KeyInk)
							]
						]
						+ SHorizontalBox::Slot().FillWidth(1.f)
						[
							SNew(SVerticalBox)
							+ SVerticalBox::Slot().AutoHeight()[Line(Animal.Label, TEXT("Bold"), 15, FLinearColor::White)]
							+ SVerticalBox::Slot().AutoHeight()[Line(bOn ? TEXT("This is you") : TEXT(" "), TEXT("Regular"), 10, DimColor)]
						]
					]
				]
			]
		];
	}
	AnimalPanel->SetContent(
		SNew(SBox).WidthOverride(538.f)
		[
			SNew(SVerticalBox)
			+ SVerticalBox::Slot().AutoHeight()[Line(TEXT("Which animal would you like to be?"), TEXT("Bold"), 20, FLinearColor::White, 538.f)]
			+ SVerticalBox::Slot().AutoHeight().Padding(0.f, 2.f, 0.f, 12.f)[Line(bFirst ? TEXT("Pick the one you like. The My animal button at the bottom of the screen changes it whenever you want.")
				: TEXT("Everybody sees you change at once, and you stay that animal next time."), TEXT("Regular"), 13, DimColor, 538.f)]
			+ SVerticalBox::Slot().AutoHeight()[Rows]
			+ SVerticalBox::Slot().AutoHeight()[Line(TEXT("Click one, or press its yellow key. Esc to change your mind."), TEXT("Regular"), 11, DimColor)]
		]);
}

void SEarthMenu::ShowBlind(const FString& Text)
{
	BlindPanel->SetVisibility(Text.IsEmpty() ? EVisibility::Collapsed : EVisibility::HitTestInvisible);
	BlindText->SetText(FText::FromString(Text));
}

void SEarthMenu::ShowStrip(bool bShow)
{
	Strip->SetVisibility(bShow ? EVisibility::SelfHitTestInvisible : EVisibility::Collapsed);
}

void SEarthMenu::ShowAsk(const FEarthAction* Action, const TArray<FString>& Choices, const TArray<FString>& Answers)
{
	AskPanel->SetVisibility(Action ? EVisibility::Visible : EVisibility::Collapsed);
	if (Action)
	{
		AskTitle->SetText(FText::FromString(Action->Ask));
		AskInput->SetText(FText::GetEmpty());
		AskInput->SetHintText(FText::FromString(FString::Printf(TEXT("for example: %s"), Action->AskHint)));
		// Answers ready to click, for a question that has some (the guide's, and the rooms there are): a click is the answer.
		AskChoices->ClearChildren();
		AskChoices->SetVisibility(Choices.Num() > 0 ? EVisibility::Visible : EVisibility::Collapsed);
		const TWeakObjectPtr<AEarthWalkHUD> Hud = Owner;
		for (int32 i = 0; i < Choices.Num(); ++i)
		{
			const FString& Choice = Choices[i];
			const FString Answer = Answers.IsValidIndex(i) ? Answers[i] : Choice;
			AskChoices->AddSlot()
			[
				SNew(SButton)
				.IsFocusable(false) // the typing line keeps the keyboard
				.ButtonStyle(&RowButton)
				.ContentPadding(FMargin(12.f, 5.f))
				.OnClicked_Lambda([Hud, Answer]()
				{
					if (AEarthWalkHUD* Screen = Hud.Get())
					{
						Screen->AskDone(Answer);
					}
					return FReply::Handled();
				})
				[
					Line(Choice, TEXT("Regular"), 12, FLinearColor::White)
				]
			];
		}
	}
}

void SEarthMenu::ShowGuide(const FString& Words, const FString& Mine, const TArray<FString>& Go, const TArray<FString>& Ask)
{
	TalkPanel->SetVisibility(EVisibility::Visible);
	TalkName->SetText(FText::FromString(TEXT("Your guide")));
	TalkInput->SetHintText(FText::FromString(TEXT("Ask your guide something else, and press Enter")));
	TalkWords->SetText(FText::FromString(Words));
	SetTalkMine(Mine);
	TalkReplies->ClearChildren();
	const TWeakObjectPtr<AEarthWalkHUD> Hud = Owner;
	for (int32 i = 0; i < Go.Num(); ++i)
	{
		TalkReplies->AddSlot()
		[
			SNew(SButton)
			.IsFocusable(false)
			.ButtonStyle(&GoButton)
			.ContentPadding(FMargin(12.f, 5.f))
			.OnClicked_Lambda([Hud, i]()
			{
				if (AEarthWalkHUD* Screen = Hud.Get())
				{
					Screen->GuideGo(i);
				}
				return FReply::Handled();
			})
			[
				Line(Go[i], TEXT("Bold"), 12, PaperInk)
			]
		];
	}
	for (const FString& Question : Ask)
	{
		TalkReplies->AddSlot()
		[
			SNew(SButton)
			.IsFocusable(false)
			.ButtonStyle(&ReplyButton)
			.ContentPadding(FMargin(10.f, 4.f))
			.OnClicked_Lambda([Hud, Question]()
			{
				if (AEarthWalkHUD* Screen = Hud.Get())
				{
					Screen->GuideAsk(Question);
				}
				return FReply::Handled();
			})
			[
				Line(Question, TEXT("Bold"), 11, PaperInk)
			]
		];
	}
}

void SEarthMenu::ShowTalk(bool bShow, const FString& Name, const TArray<TPair<FString, FString>>& Replies)
{
	TalkPanel->SetVisibility(bShow ? EVisibility::Visible : EVisibility::Collapsed);
	if (!bShow)
	{
		return;
	}
	SetTalkName(Name);
	TalkWords->SetText(FText::FromString(TEXT("...")));
	SetTalkMine(FString());
	TalkInput->SetText(FText::GetEmpty());
	TalkReplies->ClearChildren();
	const TWeakObjectPtr<AEarthWalkHUD> Hud = Owner;
	for (const TPair<FString, FString>& Reply : Replies)
	{
		const FString Words = Reply.Value;
		TalkReplies->AddSlot()
		[
			SNew(SButton)
			.IsFocusable(false) // the typing line keeps the keyboard
			.ButtonStyle(&ReplyButton)
			.ContentPadding(FMargin(10.f, 4.f))
			.OnClicked_Lambda([Hud, Words]()
			{
				if (AEarthWalkHUD* Screen = Hud.Get())
				{
					if (Words == TEXT("..."))
					{
						Screen->MenuAction(TEXT("taketo"));
					}
					else
					{
						Screen->TalkSay(Words);
					}
				}
				return FReply::Handled();
			})
			[
				Line(Reply.Key, TEXT("Bold"), 11, PaperInk)
			]
		];
	}
}

void SEarthMenu::SetTalkName(const FString& Name)
{
	TalkName->SetText(FText::FromString(Name));
	TalkInput->SetHintText(FText::FromString(FString::Printf(TEXT("Say something to %s, and press Enter"), *Name)));
}

void SEarthMenu::SetTalkWords(const FString& Text)
{
	TalkWords->SetText(FText::FromString(Text));
}

void SEarthMenu::SetTalkMine(const FString& Text)
{
	TalkMine->SetVisibility(Text.IsEmpty() ? EVisibility::Collapsed : EVisibility::HitTestInvisible);
	TalkMine->SetText(FText::FromString(Text));
}

void SEarthMenu::HandleTalked(const FText& Text, ETextCommit::Type How)
{
	AEarthWalkHUD* Hud = Owner.Get();
	if (!Hud)
	{
		return;
	}
	// Enter says it and leaves the line ready for the next thing; Esc ends the conversation.
	if (How == ETextCommit::OnEnter)
	{
		const FString Typed = Text.ToString().TrimStartAndEnd();
		TalkInput->SetText(FText::GetEmpty());
		if (!Typed.IsEmpty())
		{
			Hud->TalkSay(Typed);
		}
	}
	else if (How == ETextCommit::OnCleared)
	{
		Hud->EndTalk();
	}
}

void SEarthMenu::HandleAsked(const FText& Text, ETextCommit::Type How)
{
	AEarthWalkHUD* Hud = Owner.Get();
	if (!Hud)
	{
		return;
	}
	// Enter with something typed is the answer, and Esc (or Enter with nothing) a change of mind. A click
	// somewhere else, or another window coming to the front, is neither: the box stays, and the game
	// gives it the keyboard back (AEarthWalkHUD::Tick).
	if (How == ETextCommit::OnEnter)
	{
		Hud->AskDone(Text.ToString().TrimStartAndEnd());
	}
	else if (How == ETextCommit::OnCleared)
	{
		Hud->AskDone(FString());
	}
}
