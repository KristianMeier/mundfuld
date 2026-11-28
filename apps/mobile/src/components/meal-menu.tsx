import { Button, Host, Image, Menu } from '@expo/ui/swift-ui';
import {
  accessibilityLabel,
  contentShape,
  frame,
  labelStyle,
  shapes,
  tint,
} from '@expo/ui/swift-ui/modifiers';
import type { ComponentProps } from 'react';
import type { MenuAction } from '@/lib/action-menu';
import { MIN_TOUCH } from '@/theme/tokens';
import { useTheme } from '@/theme/use-theme';

type SFSymbol = NonNullable<ComponentProps<typeof Button>['systemImage']>;
export type MealMenuItem = MenuAction & { icon?: SFSymbol };

type Props = {
  /** The meal's name (menu title for the fallback action sheet in tests). */
  title: string;
  /** VoiceOver name of the "…" button. */
  label: string;
  items: readonly MealMenuItem[];
};

/**
 * A meal's "…" button as a native pull-down menu anchored to the button (SwiftUI `Menu` via
 * @expo/ui – a single tap opens it), instead of an action sheet from the bottom of the screen.
 * The 20 pt symbol sits in a 44 × 44 frame whose whole area is tappable (HIG hit target).
 * With no items the button is not shown. Jest replaces this with a plain button + action sheet
 * (jest/native-mocks.js), since the SwiftUI views do not render there.
 */
export function MealMenu({ label, items }: Props) {
  const { colors } = useTheme();
  if (!items.length) return null;
  return (
    <Host matchContents>
      <Menu
        label={
          <Image
            systemName="ellipsis.circle"
            size={20}
            color={colors.accent}
            modifiers={[
              frame({ minWidth: MIN_TOUCH, minHeight: MIN_TOUCH }),
              contentShape(shapes.rectangle()),
            ]}
          />
        }
        modifiers={[accessibilityLabel(label), tint(colors.accent)]}
      >
        {items.map((item) => (
          <Button
            key={item.label}
            label={item.label}
            {...(item.icon ? { systemImage: item.icon } : {})}
            role={item.destructive ? 'destructive' : 'default'}
            onPress={item.onPress}
            modifiers={[labelStyle('titleAndIcon')]}
          />
        ))}
      </Menu>
    </Host>
  );
}
