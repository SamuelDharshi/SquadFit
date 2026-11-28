import { Ionicons } from '@expo/vector-icons';
import { LinearGradient } from 'expo-linear-gradient';
import { type ComponentProps, type ReactNode } from 'react';
import {
  ActivityIndicator,
  ImageBackground,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
  type ImageSourcePropType,
  type TextInputProps,
  type TextStyle,
  type ViewStyle,
} from 'react-native';
import Svg, { Circle, Path } from 'react-native-svg';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { font, radius, spacing, useColors } from '@/theme';

export type IconName = ComponentProps<typeof Ionicons>['name'];

export function Screen({
  children,
  safeTop,
  hero,
  heroImage,
}: {
  children: ReactNode;
  safeTop?: boolean;
  /** Full-bleed header shown above the content. */
  hero?: ReactNode;
  heroImage?: ImageSourcePropType;
}) {
  const c = useColors();
  const insets = useSafeAreaInsets();
  return (
    <ScrollView
      style={{ backgroundColor: c.background }}
      keyboardShouldPersistTaps="handled"
      contentContainerStyle={{ paddingBottom: insets.bottom + spacing.xl }}>
      {heroImage ? (
        <PhotoHero image={heroImage} height={260 + insets.top}>
          {hero}
        </PhotoHero>
      ) : (
        hero && (
          <View style={[styles.header, { paddingTop: insets.top + spacing.lg }]}>{hero}</View>
        )
      )}
      <View
        style={[
          styles.screen,
          { paddingTop: safeTop && !hero && !heroImage ? insets.top + spacing.lg : spacing.md },
        ]}>
        {children}
      </View>
    </ScrollView>
  );
}

/** Photo with a fade into the page, so text on top stays readable. */
export function PhotoHero({
  image,
  height = 240,
  children,
  inset,
}: {
  image: ImageSourcePropType;
  height?: number;
  children: ReactNode;
  /** Rounded card inside the page rather than a full-bleed header. */
  inset?: boolean;
}) {
  const c = useColors();
  return (
    <ImageBackground
      source={image}
      resizeMode="cover"
      style={[styles.photo, { minHeight: height }, inset && styles.photoInset]}
      imageStyle={inset ? { borderRadius: radius.lg } : undefined}>
      <LinearGradient
        colors={['rgba(10,10,11,0.15)', 'rgba(10,10,11,0.55)', c.background]}
        style={StyleSheet.absoluteFill}
      />
      <View style={styles.slash} />
      {children}
    </ImageBackground>
  );
}

export function Card({
  children,
  tone,
  style,
}: {
  children: ReactNode;
  tone?: 'ink' | 'primary' | 'accent' | 'soft';
  style?: ViewStyle;
}) {
  const c = useColors();
  const background = tone
    ? { ink: c.ink, primary: c.primary, accent: c.accent, soft: c.primarySoft }[tone]
    : c.card;
  return <View style={[styles.card, { backgroundColor: background }, style]}>{children}</View>;
}

type Variant =
  | 'hero'
  | 'display'
  | 'number'
  | 'title'
  | 'heading'
  | 'body'
  | 'muted'
  | 'label'
  | 'warning'
  | 'error';

export function Txt({
  children,
  variant = 'body',
  style,
  color,
}: {
  children: ReactNode;
  variant?: Variant;
  style?: TextStyle;
  color?: string;
}) {
  const c = useColors();
  const colors: Partial<Record<Variant, string>> = {
    muted: c.muted,
    label: c.muted,
    warning: c.warning,
    error: c.danger,
  };
  return (
    <Text style={[styles[variant], { color: color ?? colors[variant] ?? c.text }, style]}>
      {children}
    </Text>
  );
}

export function Button({
  title,
  onPress,
  disabled,
  busy,
  secondary,
  dark,
  icon,
}: {
  title: string;
  onPress: () => void;
  disabled?: boolean;
  busy?: boolean;
  secondary?: boolean;
  dark?: boolean;
  icon?: IconName;
}) {
  const c = useColors();
  const background = secondary ? 'transparent' : dark ? '#FFFFFF' : c.primary;
  const foreground = secondary ? c.text : dark ? '#0A0A0B' : c.onPrimary;
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityState={{ disabled: disabled || busy }}
      disabled={disabled || busy}
      onPress={onPress}
      style={({ pressed }) => [
        styles.button,
        {
          backgroundColor: background,
          borderColor: secondary ? c.primary : background,
          opacity: disabled ? 0.4 : pressed ? 0.8 : 1,
        },
      ]}>
      {busy ? (
        <ActivityIndicator color={foreground} />
      ) : (
        <>
          <Text style={[styles.buttonText, { color: foreground }]}>{title}</Text>
          {icon && <Ionicons name={icon} size={18} color={foreground} />}
        </>
      )}
    </Pressable>
  );
}

export function Field({ label, ...props }: TextInputProps & { label: string }) {
  const c = useColors();
  return (
    <View style={{ gap: spacing.sm }}>
      <Text style={[styles.fieldLabel, { color: c.text }]}>{label}</Text>
      <TextInput
        accessibilityLabel={label}
        placeholderTextColor={c.muted}
        {...props}
        style={[styles.input, { color: c.text, borderColor: c.border, backgroundColor: c.card }]}
      />
    </View>
  );
}

export function Choice<T extends string | number>({
  options,
  value,
  onChange,
}: {
  options: { label: string; value: T }[];
  value: T;
  onChange: (value: T) => void;
}) {
  const c = useColors();
  return (
    <View style={styles.row}>
      {options.map((o) => {
        const selected = o.value === value;
        return (
          <Pressable
            key={String(o.value)}
            accessibilityRole="button"
            accessibilityState={{ selected }}
            onPress={() => onChange(o.value)}
            style={[
              styles.chip,
              {
                backgroundColor: selected ? c.primary : c.card,
                borderColor: selected ? c.primary : c.border,
              },
            ]}>
            <Text style={[styles.chipText, { color: selected ? c.onPrimary : c.text }]}>
              {o.label}
            </Text>
          </Pressable>
        );
      })}
    </View>
  );
}

export function ProgressBar({ value, max, color }: { value: number; max: number; color?: string }) {
  const c = useColors();
  const pct = max > 0 ? Math.min(100, (value / max) * 100) : 0;
  return (
    <View
      accessibilityRole="progressbar"
      accessibilityValue={{ min: 0, max, now: Math.min(value, max) }}
      style={[styles.track, { backgroundColor: c.track }]}>
      <View style={[styles.fill, { width: `${pct}%`, backgroundColor: color ?? c.primary }]} />
    </View>
  );
}

export function Ring({ value, max, label }: { value: number; max: number; label: string }) {
  const c = useColors();
  const size = 220;
  const stroke = 22;
  const r = (size - stroke) / 2;
  const length = 2 * Math.PI * r;
  const fraction = max > 0 ? Math.min(1, value / max) : 0;
  return (
    <View style={{ width: size, height: size, alignSelf: 'center' }}>
      <Svg width={size} height={size} style={{ transform: [{ rotate: '-90deg' }] }}>
        <Circle cx={size / 2} cy={size / 2} r={r} stroke={c.track} strokeWidth={stroke} fill="none" />
        <Circle
          cx={size / 2}
          cy={size / 2}
          r={r}
          stroke={c.primary}
          strokeWidth={stroke}
          strokeLinecap="round"
          strokeDasharray={length}
          strokeDashoffset={length * (1 - fraction)}
          fill="none"
        />
      </Svg>
      <View style={styles.ringCentre}>
        <Ionicons name="footsteps" size={26} color={c.primary} />
        <Txt variant="display">{value.toLocaleString()}</Txt>
        <Txt variant="muted">{label}</Txt>
      </View>
    </View>
  );
}

/** Round initial, used where the kit would show a profile photo. */
export function Avatar({ name, highlight }: { name: string; highlight?: boolean }) {
  const c = useColors();
  return (
    <View style={[styles.avatar, { backgroundColor: highlight ? c.primary : c.primarySoft }]}>
      <Text style={[styles.avatarText, { color: highlight ? c.onPrimary : c.primary }]}>
        {name.slice(0, 1).toUpperCase()}
      </Text>
    </View>
  );
}

export function Stat({
  icon,
  value,
  label,
  tone,
}: {
  icon: IconName;
  value: string;
  label: string;
  tone: 'primary' | 'accent' | 'ink';
}) {
  return (
    <Card tone={tone} style={{ flex: 1 }}>
      <Ionicons name={icon} size={22} color="#FFFFFF" />
      <Txt variant="number" color="#FFFFFF">
        {value}
      </Txt>
      <Txt variant="label" color="#FFFFFF">
        {label}
      </Txt>
    </Card>
  );
}

/** The SquadFit mark (same paths as public/logo.svg). */
export function Logo({ size = 56 }: { size?: number }) {
  const c = useColors();
  return (
    <Svg width={size} height={(size * 32) / 36} viewBox="0 0 36 32" accessibilityLabel="SquadFit">
      <Path d="M2 28 7 16h5L7 28Z" fill={c.primary} />
      <Path d="M11 28 18.5 10h5L16 28Z" fill={c.primary} />
      <Path d="M20 28 30 4h5L25 28Z" fill={c.primary} />
    </Svg>
  );
}

export const styles = StyleSheet.create({
  screen: { paddingHorizontal: spacing.md, gap: spacing.md },
  header: { paddingHorizontal: spacing.lg, paddingBottom: spacing.sm, gap: spacing.sm },
  photo: { justifyContent: 'flex-end', padding: spacing.lg, gap: spacing.xs, overflow: 'hidden' },
  photoInset: { borderRadius: radius.lg, overflow: 'hidden', padding: spacing.md },
  slash: { width: 56, height: 6, backgroundColor: '#FF1F3D', marginBottom: spacing.xs },
  card: {
    borderRadius: radius.lg,
    padding: spacing.md,
    gap: spacing.sm,
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.07)',
  },
  hero: { fontFamily: font.hero, fontSize: 44 },
  display: { fontFamily: font.mono, fontSize: 40, letterSpacing: -1 },
  number: { fontFamily: font.mono, fontSize: 26 },
  title: { fontFamily: font.heavy, fontSize: 28 },
  heading: { fontFamily: font.title, fontSize: 19 },
  body: { fontFamily: font.regular, fontSize: 17, lineHeight: 23 },
  muted: { fontFamily: font.regular, fontSize: 15, lineHeight: 20 },
  label: { fontFamily: font.semibold, fontSize: 13 },
  warning: { fontFamily: font.semibold, fontSize: 14, lineHeight: 20 },
  error: { fontFamily: font.semibold, fontSize: 14, lineHeight: 20 },
  button: {
    minHeight: 56,
    borderRadius: radius.button,
    borderWidth: 1,
    flexDirection: 'row',
    gap: spacing.sm,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: spacing.lg,
  },
  buttonText: { fontFamily: font.bold, fontSize: 16 },
  fieldLabel: { fontFamily: font.bold, fontSize: 14 },
  input: {
    fontFamily: font.regular,
    borderWidth: 1,
    borderRadius: radius.button,
    padding: spacing.md,
    fontSize: 16,
  },
  row: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm },
  between: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  inline: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
  chip: {
    borderWidth: 1,
    borderRadius: radius.md,
    paddingHorizontal: spacing.md,
    minHeight: 44,
    justifyContent: 'center',
  },
  chipText: { fontFamily: font.bold, fontSize: 14 },
  track: { height: 12, borderRadius: radius.pill, overflow: 'hidden' },
  fill: { height: '100%', borderRadius: radius.pill },
  avatar: {
    width: 44,
    height: 44,
    borderRadius: 8,
    alignItems: 'center',
    justifyContent: 'center',
  },
  avatarText: { fontFamily: font.heavy, fontSize: 18 },
  ringCentre: {
    position: 'absolute',
    top: 0,
    bottom: 0,
    left: 0,
    right: 0,
    alignItems: 'center',
    justifyContent: 'center',
  },
});
