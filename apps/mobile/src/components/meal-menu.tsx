import { Button, Host, Image, Menu } from '@expo/ui/swift-ui';
import { accessibilityLabel, labelStyle, tint } from '@expo/ui/swift-ui/modifiers';
import type { ComponentProps } from 'react';
import { type MenuAction, showActions } from '@/lib/action-menu';
import { useTheme } from '@/theme/use-theme';
import { IconButton } from './ui';

type SFSymbol = NonNullable<ComponentProps<typeof Button>['systemImage']>;
export type MealMenuItem = MenuAction & { icon?: SFSymbol };

type Props = {
  /** The meal's name (menu title for the fallback action sheet). */
  title: string;
  /** VoiceOver name of the "…" button. */
  label: string;
  items: readonly MealMenuItem[];
};

/**
 * A meal's "…" button as a native pull-down menu anchored to the button (SwiftUI `Menu` via
 * @expo/ui – a single tap opens it), instead of an action sheet from the bottom of the screen.
 * With no items the button is not shown.
 */
export function MealMenu({ label, items }: Props) {
  const { colors } = useTheme();
  if (!items.length) return null;
  return (
    <Host matchContents>
      <Menu
        label={<Image systemName="ellipsis.circle" size={20} color={colors.accent} />}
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

/**
 * The same menu as a plain button + action sheet. Used by screen tests (the SwiftUI views
 * do not render in Jest) and anywhere a SwiftUI host is not possible.
 */
export function MealMenuFallback({ title, label, items }: Props) {
  if (!items.length) return null;
  return <IconButton icon="more" label={label} size={32} onPress={() => showActions(title, items)} />;
}
