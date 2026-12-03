/**
 * One row of the registration form: icon, label, input, and sometimes an eye.
 *
 * The screen had SIX of these written out by hand - business name, full name,
 * email, phone, password, confirm password - at about thirty-five lines each.
 * Two hundred lines that differed in the icon, the words, and the keyboard
 * type, and were otherwise the same JSX copied six times. The copies had
 * already begun to drift: the focus ring, the placeholder colour and the
 * small-screen variants had to be kept in step by hand, and nothing checked
 * that they were.
 *
 * WHY THE REVEAL STATE LIVES HERE and not in the screen: the two password
 * fields each need their own eye, independent of the other - showing the
 * password should not also show the confirmation, or the check that they
 * match is being done by the reader instead of the form. The screen used to
 * carry two `useState`s to arrange that. A field that owns its own eye is
 * independent by construction, and there is no way to wire it wrongly.
 *
 * It takes `Localised` rather than strings, so a call site cannot forget a
 * language, and calls `t()` once per piece of text at the point of use.
 */

import React from 'react';
import { Pressable, Text, TextInput, View } from 'react-native';
import { Eye, EyeOff } from 'lucide-react-native';

import type { Localised } from '@chivago/core';
import { color } from '../../theme/index.ts';
import { t } from '../../i18n/locale.ts';
import { styles } from './styles.ts';

/** A lucide icon, as the leading glyph in the field's icon slot. */
type Glyph = React.ComponentType<{ size?: number; color?: string; strokeWidth?: number }>;

export interface FormFieldProps {
  icon: Glyph;
  label: Localised;
  placeholder: Localised;
  /** Defaults to `label`; given separately where the spoken name is fuller. */
  accessibilityLabel?: Localised;
  value: string;
  onChangeText: (next: string) => void;
  /** The screen owns which field is focused, since only one can be. */
  focused: boolean;
  onFocus: () => void;
  onBlur: () => void;
  /** A password: hides what is typed and grows an eye to reveal it. */
  secure?: boolean;
  keyboardType?: 'email-address' | 'phone-pad';
  autoCapitalize?: 'none' | 'words';
  isSmallMobile?: boolean;
  isWide?: boolean;
  /** Spacing against the field above; the first field in a run passes none. */
  marginTop?: number;
  marginBottom?: number;
}

export function FormField({
  icon: Icon,
  label,
  placeholder,
  accessibilityLabel,
  value,
  onChangeText,
  focused,
  onFocus,
  onBlur,
  secure = false,
  keyboardType,
  autoCapitalize = 'none',
  isSmallMobile = false,
  isWide = false,
  marginTop,
  marginBottom,
}: FormFieldProps) {
  const [revealed, setRevealed] = React.useState(false);
  const spoken = t(accessibilityLabel ?? label);

  return (
    <View
      style={[
        styles.fieldContainer,
        isSmallMobile && styles.fieldContainerSmall,
        isWide && styles.fieldContainerWide,
        marginTop === undefined ? null : { marginTop },
        marginBottom === undefined ? null : { marginBottom },
        focused && styles.fieldContainerFocused,
      ]}
    >
      <View style={styles.leadingIconSlot}>
        <Icon size={20} color={color.brand} strokeWidth={2} />
      </View>

      <View style={styles.inputStack}>
        <Text style={[styles.fieldLabel, isSmallMobile && styles.fieldLabelSmall]}>
          {t(label)}
        </Text>
        <TextInput
          style={[styles.textInput, isSmallMobile && styles.textInputSmall]}
          placeholder={t(placeholder)}
          placeholderTextColor={color.neutral500}
          secureTextEntry={secure && !revealed}
          keyboardType={keyboardType}
          autoCapitalize={autoCapitalize}
          autoCorrect={false}
          value={value}
          onChangeText={onChangeText}
          onFocus={onFocus}
          onBlur={onBlur}
          accessibilityLabel={spoken}
        />
      </View>

      {secure ? (
        <Pressable
          onPress={() => setRevealed((prev) => !prev)}
          accessibilityRole="button"
          /*
            The label names the field, because a screen reader meeting two
            buttons both called "Show password" cannot say which is which.
          */
          accessibilityLabel={
            revealed
              ? `${t({ en: 'Hide', th: 'ซ่อน', zh: '隐藏' })} ${spoken}`
              : `${t({ en: 'Show', th: 'แสดง', zh: '显示' })} ${spoken}`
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
