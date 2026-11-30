// A setting's id, derived from its name: one document per setting, so choosing it again is a new
// version of the same document.

import type { SettingDoc } from '@have-fish/core/documents'
import { uuidV5 } from './uuid-v5'

// Changing it changes every setting's id.
const SETTING_NAMESPACE = '499ea276-e124-4adb-b71e-aa78877fd53f'

/** A UUID v5 (RFC 9562) of the setting's name. */
export function settingId(name: SettingDoc['name']): string {
  return uuidV5(SETTING_NAMESPACE, name)
}
