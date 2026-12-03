/**
 * One row of the sign-in form: an icon, a field, and sometimes an eye.
 *
 * The screen wrote this out twice - identifier and password - at about
 * forty-five lines each, differing in the icon, the words, and whether what
 * was typed should be hidden. The copies had already begun to drift: the
 * identifier's icon is `neutral800` and the password's `neutral600`, which no
 * rule asks for and nobody chose.
 *
 * It is NOT the same component as `screens/register/FormField.tsx`, and the
 * two should not be merged. The registration form stacks a label above each
 * input because it has six fields and a person filling them needs to see what
 * each one wants after they have left it. The sign-in form is a pill with the
 * label inside as a placeholder, because it has two fields and wants to look
 * like one short step. Those are different designs, not one design written
 * twice, and folding them together would mean a prop that switches layout -
 * which is two components wearing a trench coat.
 *
 * The reveal state lives here for the same reason it does in the registration
 * field: a field that owns its own eye cannot be wired to the wrong one.
 */

import React from 'react';
import { Pressable, TextInput, View } from 'react-native';
import { Eye, EyeOff } from 'lucide-react-native';

import type { Localised } from '@chivago/core';
import { color } from '../../theme/index.ts';
import { t } from '../../i18n/locale.ts';
import { styles } from './styles.ts';

type Glyph = React.ComponentType<{ size?: number; color?: string; strokeWidth?: number }>;

export interface InputPillProps {
  icon: Glyph;
  /** Shown inside the pill, and spoken as the field's name. */
  placeholder: Localised;
  value: string;
  onChangeText: (next: string) => void;
  focused: boolean;
  onFocus: () => void;
  onBlur: () => void;
  /** A password: hides what is typed and grows an eye to reveal it. */
  secure?: boolean;
  isSmallMobile?: boolean;
  /** Spacing against the row above; the first row passes none. */
  marginTop?: number;
}

export function InputPill({
  icon: Icon,
  placeholder,
  value,
  onChangeText,
  focused,
  onFocus,
  onBlur,
  secure = false,
  isSmallMobile = false,
  marginTop,
}: InputPillProps) {
  const [revealed, setRevealed] = React.useState(false);
  const name = t(placeholder);

  return (
    <View
      style={[
        styles.inputPill,
        marginTop === undefined ? null : { marginTop },
        isSmallMobile && styles.inputPillSmall,
        focused && styles.inputPillFocused,
      ]}
    >
      <Icon size={19} color={color.neutral600} strokeWidth={2} />

      <TextInput
        style={[styles.textInput, isSmallMobile && styles.textInputSmall]}
        placeholder={name}
        placeholderTextColor={color.neutral500}
        secureTextEntry={secure && !revealed}
        autoCapitalize="none"
        autoCorrect={false}
        value={value}
        onChangeText={onChangeText}
        onFocus={onFocus}
        onBlur={onBlur}
        accessibilityLabel={name}
      />

      {secure ? (
        <Pressable
          onPress={() => setRevealed((prev) => !prev)}
          accessibilityRole="button"
          accessibilityLabel={
            revealed
              ? t({ en: 'Hide password', th: 'ซ่อนรหัสผ่าน', zh: '隐藏密码' })
              : t({ en: 'Show password', th: 'แสดงรหัสผ่าน', zh: '显示密码' })
          }
          style={styles.eyeButton}
        >
          {revealed ? (
            <EyeOff size={19} color={color.neutral600} strokeWidth={2} />
          ) : (
            <Eye size={19} color={color.neutral600} strokeWidth={2} />
          )}
        </Pressable>
      ) : null}
    </View>
  );
}
