/**
 * Shared components, mirroring the web's src/components/ui/* in the
 * DESIGN.md system: warm paper, quiet ink, coral only where the app responds.
 */
import { Image } from "expo-image";
import { useEffect, useState, type ComponentType, type ReactNode } from "react";
import {
  ActivityIndicator,
  Animated,
  Easing,
  Modal,
  Pressable,
  ScrollView,
  Text,
  TextInput,
  View,
  type PressableProps,
  type StyleProp,
  type TextInputProps,
  type TextProps,
  type TextStyle,
  type ViewStyle,
} from "react-native";
import { SafeAreaView, useSafeAreaInsets } from "react-native-safe-area-context";
import { haptics } from "@/lib/haptics";
import { IconChevronRight, IconSend, IconX } from "./icons";
import { useSwipeDown } from "./useSwipeDown";
import { KeyboardAvoid, KeyboardScroll } from "./Keyboard";
import { useColors, useTheme } from "@/theme/theme";
import { FONTS, MOTION, RADII, SPACE, TOUCH } from "@/theme/tokens";

/** A Tabler icon component (src/components/icons.ts). */
export type TablerIcon = ComponentType<{ size?: number | string; color?: string; strokeWidth?: number | string }>;

// ---------------------------------------------------------------------------
// Type

type Variant = "display" | "title" | "heading" | "body" | "bodySmall" | "ui" | "uiStrong" | "small" | "label" | "meta";

const TYPE: Record<Variant, TextStyle> = {
  display: { fontFamily: FONTS.serifMedium, fontSize: 34, lineHeight: 40, letterSpacing: -0.5 },
  title: { fontFamily: FONTS.serifMedium, fontSize: 27, lineHeight: 33, letterSpacing: -0.3 },
  heading: { fontFamily: FONTS.serifSemibold, fontSize: 20, lineHeight: 26 },
  body: { fontFamily: FONTS.serif, fontSize: 18, lineHeight: 28.8 },
  bodySmall: { fontFamily: FONTS.serif, fontSize: 16, lineHeight: 24 },
  ui: { fontFamily: FONTS.sans, fontSize: 15, lineHeight: 21 },
  uiStrong: { fontFamily: FONTS.sansMedium, fontSize: 15, lineHeight: 21 },
  small: { fontFamily: FONTS.sans, fontSize: 13, lineHeight: 18 },
  label: { fontFamily: FONTS.sansSemibold, fontSize: 12, lineHeight: 16, letterSpacing: 0.84, textTransform: "uppercase" },
  meta: { fontFamily: FONTS.sans, fontSize: 13, lineHeight: 18 },
};

export function Txt({
  variant = "ui",
  tone = "ink",
  style,
  ...rest
}: TextProps & { variant?: Variant; tone?: "ink" | "pencil" | "coral" | "danger" | "onCoral" | "paper" }) {
  const c = useColors();
  const color = {
    ink: c.ink,
    pencil: c.pencil,
    coral: c.coralInk,
    danger: c.danger,
    onCoral: c.onCoral,
    paper: c.paper,
  }[tone];
  const base = variant === "meta" || variant === "label" ? (tone === "ink" ? c.pencil : color) : color;
  return <Text maxFontSizeMultiplier={1.8} {...rest} style={[TYPE[variant], { color: base }, style]} />;
}

// ---------------------------------------------------------------------------
// Icons

export function Icon({
  icon: I,
  size = 22,
  color,
  tone = "ink",
}: {
  icon: TablerIcon;
  size?: number;
  color?: string;
  tone?: "ink" | "pencil" | "coral" | "onCoral";
}) {
  const c = useColors();
  const fill = color ?? { ink: c.ink, pencil: c.pencil, coral: c.coralInk, onCoral: c.onCoral }[tone];
  return <I size={size} color={fill} strokeWidth={1.5} />;
}

// ---------------------------------------------------------------------------
// Press feedback: scale down a touch on press (160ms ease-out, no springs),
// a plain fade with Reduce Motion.

export function PressScale({
  scale = MOTION.pressCard,
  style,
  containerStyle,
  children,
  onPressIn,
  onPressOut,
  ...rest
}: PressableProps & {
  scale?: number;
  style?: StyleProp<ViewStyle>;
  /** The touch target around what scales (flex sizing in a row). */
  containerStyle?: StyleProp<ViewStyle>;
  children: ReactNode;
}) {
  const { reduceMotion } = useTheme();
  const [v] = useState(() => new Animated.Value(0));
  const to = (value: number) =>
    Animated.timing(v, {
      toValue: value,
      duration: MOTION.fast,
      easing: Easing.out(Easing.quad),
      useNativeDriver: true,
    }).start();
  const transform = reduceMotion
    ? undefined
    : [{ scale: v.interpolate({ inputRange: [0, 1], outputRange: [1, scale] }) }];
  const opacity = reduceMotion ? v.interpolate({ inputRange: [0, 1], outputRange: [1, 0.7] }) : 1;
  return (
    <Pressable
      {...rest}
      style={containerStyle}
      onPressIn={(e) => {
        to(1);
        onPressIn?.(e);
      }}
      onPressOut={(e) => {
        to(0);
        onPressOut?.(e);
      }}
    >
      <Animated.View style={[style, { transform, opacity }]}>{children}</Animated.View>
    </Pressable>
  );
}

/** Fade (and with motion allowed, rise a few px) in on mount. */
export function FadeIn({ children, style }: { children: ReactNode; style?: StyleProp<ViewStyle> }) {
  const { reduceMotion } = useTheme();
  const [v] = useState(() => new Animated.Value(0));
  useEffect(() => {
    Animated.timing(v, { toValue: 1, duration: MOTION.base, easing: Easing.out(Easing.quad), useNativeDriver: true }).start();
  }, [v]);
  const translateY = reduceMotion ? 0 : v.interpolate({ inputRange: [0, 1], outputRange: [6, 0] });
  return <Animated.View style={[style, { opacity: v, transform: [{ translateY }] }]}>{children}</Animated.View>;
}

// ---------------------------------------------------------------------------
// Buttons

type ButtonKind = "primary" | "coral" | "secondary" | "ghost" | "danger";

export function Button({
  label,
  onPress,
  kind = "primary",
  size = "md",
  icon,
  loading,
  disabled,
  full,
  accessibilityLabel,
  style,
}: {
  label: string;
  onPress?: () => void;
  kind?: ButtonKind;
  size?: "sm" | "md" | "lg";
  icon?: TablerIcon;
  loading?: boolean;
  disabled?: boolean;
  full?: boolean;
  accessibilityLabel?: string;
  style?: StyleProp<ViewStyle>;
}) {
  const c = useColors();
  const height = { sm: 36, md: TOUCH, lg: 52 }[size];
  const palette = {
    primary: { bg: c.ink, fg: c.paper, border: c.ink },
    coral: { bg: c.coral, fg: c.onCoral, border: c.coral },
    secondary: { bg: "transparent", fg: c.ink, border: c.ruleStrong },
    ghost: { bg: "transparent", fg: c.ink, border: "transparent" },
    danger: { bg: "transparent", fg: c.danger, border: c.danger },
  }[kind];
  const off = disabled || loading;
  return (
    <PressScale
      onPress={off ? undefined : onPress}
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel ?? label}
      accessibilityState={{ disabled: !!off, busy: !!loading }}
      hitSlop={size === "sm" ? 4 : 0}
      style={[
        {
          height,
          minWidth: TOUCH,
          paddingHorizontal: size === "sm" ? 14 : 20,
          borderRadius: RADII.pill,
          backgroundColor: palette.bg,
          borderWidth: 1,
          borderColor: palette.border,
          flexDirection: "row",
          alignItems: "center",
          justifyContent: "center",
          gap: 8,
          opacity: off ? 0.5 : 1,
          alignSelf: full ? "stretch" : "flex-start",
        },
        style,
      ]}
    >
      {loading ? (
        <ActivityIndicator color={palette.fg} />
      ) : (
        <>
          {icon ? <Icon icon={icon} size={18} color={palette.fg} /> : null}
          <Text style={[TYPE.uiStrong, { color: palette.fg }]} maxFontSizeMultiplier={1.5}>
            {label}
          </Text>
        </>
      )}
    </PressScale>
  );
}

export function IconButton({
  icon,
  label,
  onPress,
  tone = "ink",
  size = 22,
  badge,
  disabled,
  selected,
}: {
  icon: TablerIcon;
  label: string;
  /** The screen it opens is this one: a sand circle, as in the bottom nav. */
  selected?: boolean;
  onPress?: () => void;
  tone?: "ink" | "pencil" | "coral";
  size?: number;
  badge?: boolean;
  disabled?: boolean;
}) {
  const c = useColors();
  return (
    <PressScale
      onPress={disabled ? undefined : onPress}
      disabled={disabled}
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={disabled ? { disabled: true } : selected !== undefined ? { selected } : undefined}
      scale={MOTION.pressReaction}
      style={{ width: TOUCH, height: TOUCH, alignItems: "center", justifyContent: "center", borderRadius: TOUCH / 2, opacity: disabled ? 0.4 : 1, backgroundColor: selected ? c.sand : undefined }}
    >
      <Icon icon={icon} size={size} tone={tone} />
      {badge ? (
        <View
          style={{ position: "absolute", top: 10, right: 10, width: 8, height: 8, borderRadius: 4, backgroundColor: c.coral }}
        />
      ) : null}
    </PressScale>
  );
}

/**
 * The send button on every reply and chat box, and the composer: a 44px
 * coral circle with the send icon in ink. Sand with a pencil icon while
 * there's nothing to send. `label` says who is sending ("Send as @handle",
 * "Post anonymously").
 */
export function SendButton({
  label,
  onPress,
  ready,
  busy,
}: {
  label: string;
  onPress: () => void;
  ready: boolean;
  busy?: boolean;
}) {
  const c = useColors();
  return (
    <PressScale
      onPress={ready && !busy ? onPress : undefined}
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ disabled: !ready || !!busy, busy: !!busy }}
      scale={MOTION.pressReaction}
      style={{
        width: TOUCH,
        height: TOUCH,
        borderRadius: RADII.pill,
        alignItems: "center",
        justifyContent: "center",
        backgroundColor: ready ? c.coral : c.sand,
      }}
    >
      {busy ? (
        <ActivityIndicator color={c.onCoral} size="small" />
      ) : (
        <Icon icon={IconSend} size={20} tone={ready ? "onCoral" : "pencil"} />
      )}
    </PressScale>
  );
}

// ---------------------------------------------------------------------------
// Chips and segmented control

export function Chip({
  label,
  selected,
  onPress,
  icon,
}: {
  label: string;
  selected?: boolean;
  onPress?: () => void;
  icon?: TablerIcon;
}) {
  const c = useColors();
  return (
    <PressScale
      onPress={() => {
        haptics.selection();
        onPress?.();
      }}
      scale={MOTION.pressReaction}
      accessibilityRole="button"
      accessibilityState={{ selected: !!selected }}
      style={{
        height: 36,
        paddingHorizontal: 14,
        borderRadius: RADII.pill,
        backgroundColor: selected ? c.coralTint : c.sand,
        flexDirection: "row",
        alignItems: "center",
        gap: 6,
      }}
      hitSlop={4}
    >
      {icon ? <Icon icon={icon} size={16} tone={selected ? "coral" : "pencil"} /> : null}
      <Txt variant="small" tone={selected ? "coral" : "ink"} style={{ fontFamily: FONTS.sansMedium }}>
        {label}
      </Txt>
    </PressScale>
  );
}

export function ChipRow({ children }: { children: ReactNode }) {
  return (
    <ScrollView
      horizontal
      showsHorizontalScrollIndicator={false}
      contentContainerStyle={{ gap: 8, paddingHorizontal: SPACE.screen, paddingVertical: 4 }}
    >
      {children}
    </ScrollView>
  );
}

export function Segmented<T extends string>({
  options,
  value,
  onChange,
}: {
  options: readonly { value: T; label: string; icon?: TablerIcon }[];
  value: T;
  onChange: (v: T) => void;
}) {
  const c = useColors();
  return (
    <View
      accessibilityRole="tablist"
      style={{ flexDirection: "row", backgroundColor: c.sand, borderRadius: RADII.pill, padding: 4 }}
    >
      {options.map((o) => {
        const on = o.value === value;
        return (
          <Pressable
            key={o.value}
            accessibilityRole="tab"
            accessibilityState={{ selected: on }}
            onPress={() => {
              if (!on) {
                haptics.selection();
                onChange(o.value);
              }
            }}
            style={{
              flex: 1,
              height: 38,
              borderRadius: RADII.pill,
              alignItems: "center",
              justifyContent: "center",
              flexDirection: "row",
              gap: 6,
              backgroundColor: on ? c.sheet : "transparent",
            }}
          >
            {o.icon ? <Icon icon={o.icon} size={18} tone={on ? "ink" : "pencil"} /> : null}
            <Txt variant="small" tone={on ? "ink" : "pencil"} style={{ fontFamily: on ? FONTS.sansSemibold : FONTS.sansMedium }}>
              {o.label}
            </Txt>
          </Pressable>
        );
      })}
    </View>
  );
}

/**
 * Tabs with a coral underline (Feed.dc.html "Following / Discover",
 * Inbox.dc.html, Profile.dc.html): 44px tall, the labels side by side over
 * a hairline.
 */
export function TabStrip<T extends string>({
  options,
  value,
  onChange,
  style,
  fill = false,
}: {
  options: readonly { value: T; label: string }[];
  value: T;
  onChange: (v: T) => void;
  style?: StyleProp<ViewStyle>;
  /**
   * Equal widths across the row, never scrolling (F.39, the profile's
   * tabs): at 320pt and the largest text size a label shrinks to fit
   * rather than being cut off.
   */
  fill?: boolean;
}) {
  const c = useColors();
  return (
    <View
      accessibilityRole="tablist"
      style={[
        {
          flexDirection: "row",
          gap: fill ? 0 : 24,
          borderBottomWidth: 1,
          borderBottomColor: c.rule,
          paddingHorizontal: fill ? 8 : SPACE.screen,
        },
        style,
      ]}
    >
      {options.map((o) => {
        const on = o.value === value;
        return (
          <Pressable
            key={o.value}
            accessibilityRole="tab"
            accessibilityState={{ selected: on }}
            onPress={() => {
              if (!on) {
                haptics.selection();
                onChange(o.value);
              }
            }}
            style={{
              height: fill ? undefined : TOUCH,
              minHeight: TOUCH,
              flex: fill ? 1 : undefined,
              minWidth: 0,
              paddingHorizontal: fill ? 4 : 0,
              alignItems: fill ? "center" : undefined,
              justifyContent: "center",
              marginBottom: -1,
              borderBottomWidth: 2,
              borderBottomColor: on ? c.coral : "transparent",
            }}
          >
            <Txt
              variant="ui"
              tone={on ? "ink" : "pencil"}
              style={{ fontFamily: FONTS.sansMedium, fontSize: 15, textAlign: fill ? "center" : undefined }}
              {...(fill ? { numberOfLines: 1, adjustsFontSizeToFit: true, minimumFontScale: 0.6 } : {})}
            >
              {o.label}
            </Txt>
          </Pressable>
        );
      })}
    </View>
  );
}

// ---------------------------------------------------------------------------
// Surfaces

export function Card({ children, style, raised }: { children: ReactNode; style?: StyleProp<ViewStyle>; raised?: boolean }) {
  const c = useColors();
  return (
    <View
      style={[
        {
          backgroundColor: c.sheet,
          borderRadius: RADII.card,
          borderWidth: 1,
          borderColor: c.rule,
          padding: 16,
        },
        raised && {
          shadowColor: "#1F1D1B",
          shadowOpacity: 0.22,
          shadowRadius: 12,
          shadowOffset: { width: 0, height: 8 },
          elevation: 2,
        },
        style,
      ]}
    >
      {children}
    </View>
  );
}

export function Divider({ inset = 0 }: { inset?: number }) {
  const c = useColors();
  return <View style={{ height: 1, backgroundColor: c.rule, marginLeft: inset }} />;
}

export function Screen({
  children,
  edges = ["top"],
  style,
}: {
  children: ReactNode;
  edges?: ("top" | "bottom" | "left" | "right")[];
  style?: StyleProp<ViewStyle>;
}) {
  const c = useColors();
  return (
    <SafeAreaView edges={edges} style={[{ flex: 1, backgroundColor: c.paper }, style]}>
      {children}
    </SafeAreaView>
  );
}

export function Section({ title, children, footer }: { title?: string; children: ReactNode; footer?: string }) {
  return (
    <View style={{ gap: 8 }}>
      {title ? (
        <Txt variant="label" style={{ paddingHorizontal: 4 }}>
          {title}
        </Txt>
      ) : null}
      <Card style={{ padding: 0, overflow: "hidden" }}>{children}</Card>
      {footer ? (
        <Txt variant="meta" style={{ paddingHorizontal: 4 }}>
          {footer}
        </Txt>
      ) : null}
    </View>
  );
}

export function Row({
  icon,
  label,
  detail,
  onPress,
  tone = "ink",
  right,
  accessibilityHint,
  value,
  link,
}: {
  icon?: TablerIcon;
  label: string;
  detail?: string;
  onPress?: () => void;
  tone?: "ink" | "danger" | "coral";
  right?: ReactNode;
  accessibilityHint?: string;
  /** Settings.dc.html rows: a value on the right ("People I follow", "2"). */
  value?: string;
  /** Settings.dc.html rows: 56px tall, with › on the right when it opens something. */
  link?: boolean;
}) {
  const c = useColors();
  const content = (
    <View style={{ flexDirection: "row", alignItems: "center", gap: 12, minHeight: link ? 56 : 52, paddingHorizontal: 16, paddingVertical: 10 }}>
      {icon ? <Icon icon={icon} size={20} color={tone === "danger" ? c.danger : tone === "coral" ? c.coralInk : c.ink} /> : null}
      <View style={{ flex: 1, gap: 2 }}>
        <Txt variant="ui" tone={tone === "danger" ? "danger" : tone === "coral" ? "coral" : "ink"}>
          {label}
        </Txt>
        {detail ? <Txt variant="meta">{detail}</Txt> : null}
      </View>
      {right}
      {value || (link && onPress && tone !== "danger") ? (
        <View style={{ flexDirection: "row", alignItems: "center", gap: 4, flexShrink: 1, maxWidth: "50%" }}>
          {value ? (
            <Txt variant="ui" tone="pencil" numberOfLines={1} style={{ fontSize: 14, flexShrink: 1 }}>
              {value}
            </Txt>
          ) : null}
          {link && onPress && tone !== "danger" ? <Icon icon={IconChevronRight} size={16} tone="pencil" /> : null}
        </View>
      ) : null}
    </View>
  );
  if (!onPress) return content;
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={value ? `${label}, ${value}` : undefined}
      accessibilityHint={accessibilityHint}
      style={({ pressed }) => ({ backgroundColor: pressed ? c.sand : "transparent" })}
    >
      {content}
    </Pressable>
  );
}

/** A switch row; selection haptic on change (DESIGN.md). */
/**
 * The switch (F.38): the drawer's Night switch, used everywhere. A 44 × 26
 * track, coral when on and rule-strong when off (3:1 against paper), with a
 * 20px knob in the sheet colour. Drawn rather than the platform's, so it looks
 * the same on iOS and Android. It's only the picture: the row around it is
 * the control (accessibilityRole "switch").
 */
export function Switch({ on, disabled }: { on: boolean; disabled?: boolean }) {
  const c = useColors();
  return (
    <View
      accessible={false}
      importantForAccessibility="no-hide-descendants"
      style={{
        width: 44,
        height: 26,
        borderRadius: 13,
        padding: 3,
        backgroundColor: on ? c.coral : c.ruleStrong,
        alignItems: on ? "flex-end" : "flex-start",
        opacity: disabled ? 0.4 : 1,
      }}
    >
      <View style={{ width: 20, height: 20, borderRadius: 10, backgroundColor: c.sheet }} />
    </View>
  );
}

/** A label (and a line under it) with a Switch; the whole row toggles. */
export function ToggleRow({
  label,
  detail,
  value,
  onChange,
  disabled,
}: {
  label: string;
  detail?: string;
  value: boolean;
  onChange: (v: boolean) => void;
  disabled?: boolean;
}) {
  const c = useColors();
  return (
    <Pressable
      accessibilityRole="switch"
      accessibilityLabel={label}
      accessibilityHint={detail}
      accessibilityState={{ checked: value, disabled: !!disabled }}
      disabled={disabled}
      onPress={() => {
        haptics.selection();
        onChange(!value);
      }}
      style={({ pressed }) => ({
        flexDirection: "row",
        alignItems: "center",
        gap: 12,
        minHeight: 56,
        paddingHorizontal: 16,
        paddingVertical: 10,
        backgroundColor: pressed ? c.sand : undefined,
      })}
    >
      <View style={{ flex: 1, gap: 2 }}>
        <Txt variant="ui" style={disabled ? { color: c.pencil } : undefined}>
          {label}
        </Txt>
        {detail ? <Txt variant="meta">{detail}</Txt> : null}
      </View>
      <Switch on={value} disabled={disabled} />
    </Pressable>
  );
}

// ---------------------------------------------------------------------------
// Inputs

export function Field({
  label,
  hint,
  error,
  style,
  ...rest
}: TextInputProps & { label?: string; hint?: string; error?: string | null }) {
  const c = useColors();
  const [focused, setFocused] = useState(false);
  return (
    <View style={{ gap: 6 }}>
      {label ? <Txt variant="label">{label}</Txt> : null}
      <TextInput
        placeholderTextColor={c.pencil}
        selectionColor={c.coral}
        accessibilityLabel={label}
        maxFontSizeMultiplier={1.6}
        {...rest}
        onFocus={(e) => {
          setFocused(true);
          rest.onFocus?.(e);
        }}
        onBlur={(e) => {
          setFocused(false);
          rest.onBlur?.(e);
        }}
        style={[
          TYPE.ui,
          {
            color: c.ink,
            backgroundColor: c.sheet,
            borderWidth: focused ? 2 : 1,
            borderColor: error ? c.danger : focused ? c.coral : c.ruleStrong,
            borderRadius: RADII.input,
            minHeight: 48,
            paddingHorizontal: focused ? 13 : 14,
            paddingVertical: 12,
          },
          style,
        ]}
      />
      {error ? (
        <Txt variant="small" tone="danger" accessibilityRole="alert">
          {error}
        </Txt>
      ) : hint ? (
        <Txt variant="meta">{hint}</Txt>
      ) : null}
    </View>
  );
}

// ---------------------------------------------------------------------------
// Avatars and badges

export function Avatar({
  uri,
  name,
  size = 36,
  square,
}: {
  uri?: string | null;
  name?: string | null;
  size?: number;
  square?: boolean;
}) {
  const c = useColors();
  const radius = square ? RADII.community : size / 2;
  if (uri) {
    return (
      <Image
        source={{ uri }}
        style={{ width: size, height: size, borderRadius: radius, backgroundColor: c.sand }}
        contentFit="cover"
        accessibilityIgnoresInvertColors
        transition={160}
      />
    );
  }
  const letter = (name ?? "?").replace(/^@/, "").charAt(0).toUpperCase() || "?";
  return (
    <View
      style={{
        width: size,
        height: size,
        borderRadius: radius,
        backgroundColor: c.sand,
        alignItems: "center",
        justifyContent: "center",
      }}
    >
      <Text style={{ fontFamily: FONTS.serifMedium, fontSize: size * 0.44, color: c.pencil }}>{letter}</Text>
    </View>
  );
}

// ---------------------------------------------------------------------------
// States

export function Loading({ label = "Loading" }: { label?: string }) {
  const c = useColors();
  return (
    <View style={{ padding: 32, alignItems: "center" }} accessibilityLabel={label}>
      <ActivityIndicator color={c.pencil} />
    </View>
  );
}

export function EmptyState({
  icon,
  title,
  body,
  action,
}: {
  icon?: TablerIcon;
  title: string;
  body?: string;
  action?: ReactNode;
}) {
  return (
    <View style={{ padding: 32, alignItems: "center", gap: 10 }}>
      {icon ? <Icon icon={icon} size={28} tone="pencil" /> : null}
      <Txt variant="heading" style={{ textAlign: "center" }}>
        {title}
      </Txt>
      {body ? (
        <Txt variant="ui" tone="pencil" style={{ textAlign: "center" }}>
          {body}
        </Txt>
      ) : null}
      {action}
    </View>
  );
}

export function ErrorNote({ message, onRetry }: { message: string; onRetry?: () => void }) {
  const c = useColors();
  return (
    <View
      accessibilityRole="alert"
      style={{ margin: SPACE.screen, padding: 14, borderRadius: RADII.input, backgroundColor: c.coralTint, gap: 8 }}
    >
      <Txt variant="ui" tone="ink">
        {message}
      </Txt>
      {onRetry ? <Button label="Try again" kind="secondary" size="sm" onPress={onRetry} /> : null}
    </View>
  );
}

// ---------------------------------------------------------------------------
// Bottom sheet

export function Sheet({
  open,
  onClose,
  title,
  children,
  scroll = true,
}: {
  open: boolean;
  onClose: () => void;
  title?: string;
  children: ReactNode;
  /** False: the children manage their own scrolling (lists, pagers). */
  scroll?: boolean;
}) {
  const c = useColors();
  const { reduceMotion } = useTheme();
  const insets = useSafeAreaInsets();
  // Closes with the X, the scrim, Android's back button (onRequestClose)
  // and a swipe down on the top.
  const swipe = useSwipeDown(onClose, open);
  return (
    <Modal
      visible={open}
      transparent
      animationType={reduceMotion ? "fade" : "slide"}
      onRequestClose={onClose}
      statusBarTranslucent
      navigationBarTranslucent
    >
      {/* The sheet rides on top of the keyboard, so its fields stay in view (F.21). */}
      <KeyboardAvoid style={{ backgroundColor: c.scrim }}>
      <Pressable style={{ flex: 1 }} onPress={onClose} accessibilityLabel="Close" />
      <Animated.View
        accessibilityViewIsModal
        style={{
          backgroundColor: c.sheet,
          borderTopLeftRadius: RADII.card,
          borderTopRightRadius: RADII.card,
          paddingBottom: insets.bottom + 12,
          paddingTop: 8,
          maxHeight: "88%",
          transform: [{ translateY: swipe.translateY }],
        }}
      >
        <View {...swipe.panHandlers}>
          <View style={{ alignSelf: "center", width: 36, height: 4, borderRadius: 2, backgroundColor: c.rule }} />
          <View style={{ flexDirection: "row", alignItems: "center", paddingLeft: SPACE.screen, paddingRight: 4 }}>
            <View style={{ flex: 1 }}>
              {title ? (
                <Txt variant="heading" style={{ paddingVertical: 8 }} accessibilityRole="header">
                  {title}
                </Txt>
              ) : null}
            </View>
            <IconButton icon={IconX} label="Close" tone="pencil" size={20} onPress={onClose} />
          </View>
        </View>
        {scroll ? (
          <KeyboardScroll bounces={false} containerStyle={{ flexShrink: 1 }}>
            {children}
          </KeyboardScroll>
        ) : (
          children
        )}
      </Animated.View>
      </KeyboardAvoid>
    </Modal>
  );
}

export type MenuItem = {
  label: string;
  icon?: TablerIcon;
  onPress: () => void;
  destructive?: boolean;
  detail?: string;
};

export function ActionMenu({
  open,
  onClose,
  title,
  items,
}: {
  open: boolean;
  onClose: () => void;
  title?: string;
  items: MenuItem[];
}) {
  return (
    <Sheet open={open} onClose={onClose} title={title}>
      {items.map((item) => (
        <Row
          key={item.label}
          icon={item.icon}
          label={item.label}
          detail={item.detail}
          tone={item.destructive ? "danger" : "ink"}
          onPress={() => {
            onClose();
            item.onPress();
          }}
        />
      ))}
    </Sheet>
  );
}

// ---------------------------------------------------------------------------
// Logo

export function Logo({ size = 28 }: { size?: number }) {
  return (
    <Image
      source={require("../../assets/logo.png")}
      style={{ width: size, height: size }}
      accessibilityLabel="Ostracon"
      accessibilityIgnoresInvertColors
    />
  );
}
