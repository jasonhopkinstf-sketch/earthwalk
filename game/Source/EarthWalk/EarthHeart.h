#pragma once

#include "Brushes/SlateRoundedBoxBrush.h"
#include "CoreMinimal.h"
#include "Rendering/DrawElements.h"
#include "Styling/CoreStyle.h"
#include "Styling/SlateBrush.h"

/**
 * A heart about a spot: the mark of a friend the player talked to, on the little map and on the map of the
 * world (heart() in server/public/js/mapmarks.js draws the browser's). A square stood on its corner with a
 * disc on each of its two upper sides, in ink and then a little smaller in the colour. Half is half the
 * heart's width. It takes two layers: Layer and Layer + 1.
 */
namespace EarthHeart
{
	/**
	 * A brush that draws a disc in a box so wide. Its corner must be half the box, no more: a rounded box whose
	 * corner is several times its half-width draws nothing at all. One is kept for each width asked for (to a
	 * tenth), and there are only a few: the marks are of fixed sizes.
	 */
	inline const FSlateBrush* DiscOf(float Wide)
	{
		static TMap<int32, TSharedPtr<FSlateRoundedBoxBrush>> Kept;
		TSharedPtr<FSlateRoundedBoxBrush>& Brush = Kept.FindOrAdd(FMath::RoundToInt32(Wide * 10.f));
		if (!Brush.IsValid())
		{
			Brush = MakeShared<FSlateRoundedBoxBrush>(FLinearColor::White, Wide * 0.5f);
		}
		return Brush.Get();
	}

	inline void Draw(FSlateWindowElementList& Out, int32 Layer, const FGeometry& Geo, const FVector2f& At, float Half, const FLinearColor& Colour, const FLinearColor& Ink)
	{
		const FSlateBrush* Plain = FCoreStyle::Get().GetBrush("WhiteBrush");
		for (int32 Pass = 0; Pass < 2; ++Pass)
		{
			const FLinearColor& Tint = Pass == 0 ? Ink : Colour;
			// The square's side: the heart is 1.707 of them wide, and 1.561 tall (the discs stand 0.854 above its middle, its corner 0.707 below).
			const float Side = (Half + (Pass == 0 ? 1.6f : 0.f)) / 0.854f;
			const FVector2f Middle = At + FVector2f(0.f, Side * 0.0735f);
			FSlateDrawElement::MakeRotatedBox(Out, Layer + Pass, Geo.ToPaintGeometry(FVector2f(Side), FSlateLayoutTransform(Middle - FVector2f(Side * 0.5f))), Plain, ESlateDrawEffect::None,
				UE_PI / 4.f, TOptional<FVector2f>(), FSlateDrawElement::RelativeToElement, Tint);
			const FSlateBrush* Disc = DiscOf(Side);
			for (int32 Left = -1; Left <= 1; Left += 2)
			{
				const FVector2f Lobe = Middle + FVector2f(Left * Side * 0.3536f, -Side * 0.3536f);
				FSlateDrawElement::MakeBox(Out, Layer + Pass, Geo.ToPaintGeometry(FVector2f(Side), FSlateLayoutTransform(Lobe - FVector2f(Side * 0.5f))), Disc, ESlateDrawEffect::None, Tint);
			}
		}
	}
}
