import { useState } from 'react';
import { Pressable, View } from 'react-native';
import type { Category } from '@/domain/types';
import { addCategory } from '@/data/actions';
import { CATEGORY_ICONS } from '../categoryIcons';
import { radius, space, useTheme } from '../theme';
import { Button, IconCircle } from './core';
import { Sheet, toast } from './feedback';
import { Field, TextField } from './forms';

/**
 * "New category" without leaving the entry you're adding: name it, pick an icon, and it is selected
 * on the form. A category of the same name is reused rather than duplicated.
 *
 * Mount it with a `key` that changes each time it opens, so a fresh name and icon are shown.
 */
export function NewCategorySheet({ visible, kind, onClose, onCreated }: { visible: boolean; kind: Category['kind']; onClose: () => void; onCreated: (c: Category) => void }) {
  const { colors } = useTheme();
  const [name, setName] = useState('');
  const [icon, setIcon] = useState<string>('pricetag');
  const [saving, setSaving] = useState(false);

  const save = async () => {
    if (!name.trim()) return toast('Give it a name', { tone: 'error' });
    setSaving(true);
    try {
      const { category, existed } = await addCategory({ name, icon, kind });
      toast(existed ? `${category.name} was already there: picked it` : `${category.name} added`, { tone: 'success' });
      onCreated(category);
      onClose();
    } catch (e) {
      toast((e as Error).message, { tone: 'error' });
    } finally {
      setSaving(false);
    }
  };

  return (
    <Sheet visible={visible} onClose={onClose} title={kind === 'income' ? 'New money-in category' : 'New spending category'} footer={<Button title="Add and use it" icon="checkmark" size="lg" loading={saving} onPress={save} />}>
      <TextField label="Name" value={name} onChangeText={setName} placeholder={kind === 'income' ? 'Freelance, rent received…' : 'Pets, gym, gifts…'} autoCapitalize="sentences" autoFocus maxLength={40} />
      <Field label="Icon">
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space(1) }}>
          {CATEGORY_ICONS.map((i) => {
            const on = icon === i;
            return (
              <Pressable
                key={i}
                onPress={() => setIcon(i)}
                accessibilityRole="radio"
                accessibilityState={{ checked: on }}
                accessibilityLabel={i.replace(/-/g, ' ')}
                style={{ borderRadius: radius.md, borderWidth: 2, borderColor: on ? colors.primary : 'transparent', padding: 1 }}
              >
                <IconCircle name={i} size={40} />
              </Pressable>
            );
          })}
        </View>
      </Field>
    </Sheet>
  );
}
