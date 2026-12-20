import React, { useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { Button, Checkbox, SegmentedButtons, Text, TextInput, useTheme } from 'react-native-paper';
import { VideoConsentRelationship } from '@pitch-tracker/shared';
import { semantic } from '../../styles/theme';

interface Props {
    playerName: string;
    submitting?: boolean;
    onSubmit: (data: { relationship: VideoConsentRelationship; guardian_name: string }) => void;
    onCancel?: () => void;
}

// Parent / guardian consent gate. Shown before any recording of a player
// who has no active consent on file. The recording user attests that the
// named parent/guardian (or the adult player) agreed.
export default function ConsentForm({ playerName, submitting, onSubmit, onCancel }: Props) {
    const theme = useTheme();
    const [relationship, setRelationship] = useState<VideoConsentRelationship>('parent');
    const [name, setName] = useState('');
    const [attested, setAttested] = useState(false);

    const isSelf = relationship === 'self_adult';
    const canSubmit = name.trim().length > 1 && attested && !submitting;

    return (
        <View style={styles.container}>
            <Text variant="titleMedium" style={styles.title}>
                Video consent for {playerName}
            </Text>
            <View style={styles.notice}>
                <Text variant="bodySmall" style={{ color: semantic.warningText }}>
                    Clips of {playerName} are recorded, stored privately for your team and replayed in PitchChart. A parent or
                    guardian must agree before any clip of a minor is saved. Consent can be revoked and clips deleted at any time
                    from Team → Video privacy.
                </Text>
            </View>

            <SegmentedButtons
                value={relationship}
                onValueChange={(v) => setRelationship(v as VideoConsentRelationship)}
                buttons={[
                    { value: 'parent', label: 'Parent' },
                    { value: 'guardian', label: 'Guardian' },
                    { value: 'self_adult', label: 'Player 18+' },
                ]}
                style={styles.field}
            />

            <TextInput
                mode="outlined"
                label={isSelf ? "Player's full name" : "Parent or guardian's full name"}
                value={name}
                onChangeText={setName}
                autoCapitalize="words"
                style={styles.field}
            />

            <Checkbox.Item
                status={attested ? 'checked' : 'unchecked'}
                onPress={() => setAttested(!attested)}
                label={
                    isSelf
                        ? `${playerName} is 18 or older and agrees to be recorded.`
                        : `${name.trim() || 'This parent or guardian'} agrees to ${playerName} being recorded.`
                }
                position="leading"
                labelStyle={{ textAlign: 'left', color: theme.colors.onSurface }}
                style={styles.checkbox}
            />

            <View style={styles.actions}>
                {onCancel && (
                    <Button mode="outlined" onPress={onCancel} style={styles.button} contentStyle={styles.buttonContent}>
                        Cancel
                    </Button>
                )}
                <Button
                    mode="contained"
                    onPress={() => onSubmit({ relationship, guardian_name: name.trim() })}
                    disabled={!canSubmit}
                    loading={submitting}
                    style={styles.button}
                    contentStyle={styles.buttonContent}
                >
                    Save consent
                </Button>
            </View>
        </View>
    );
}

const styles = StyleSheet.create({
    container: { gap: 12 },
    title: { fontWeight: '600' },
    notice: {
        backgroundColor: semantic.warningBg,
        borderColor: semantic.warningBorder,
        borderWidth: 1,
        borderRadius: 8,
        padding: 12,
    },
    field: { marginTop: 4 },
    checkbox: { paddingHorizontal: 0, minHeight: 44 },
    actions: { flexDirection: 'row', gap: 12, justifyContent: 'flex-end' },
    button: { minWidth: 120 },
    buttonContent: { minHeight: 44 },
});
