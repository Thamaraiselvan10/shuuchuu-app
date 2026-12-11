import * as f01 from './flows/f01-first-run.mjs';
import * as f02 from './flows/f02-today.mjs';
import * as f03 from './flows/f03-tasks.mjs';
import * as f04 from './flows/f04-focus.mjs';
import * as f05 from './flows/f05-goals.mjs';
import * as f06 from './flows/f06-habits.mjs';
import * as f07 from './flows/f07-calendar.mjs';
import * as f08 from './flows/f08-notes.mjs';
import * as f09 from './flows/f09-diary.mjs';
import * as f10 from './flows/f10-wellness.mjs';
import * as f11 from './flows/f11-momentum.mjs';
import * as f12 from './flows/f12-extensions.mjs';
import * as f13 from './flows/f13-settings.mjs';
import * as f14 from './flows/f14-profile-nav.mjs';
import * as f15 from './flows/f15-offline.mjs';
import * as f16 from './flows/f16-persist.mjs';
import * as f17 from './flows/f17-account.mjs';
import * as f18 from './flows/f18-sync.mjs';
import * as f19 from './flows/f19-grove.mjs';
import * as f20 from './flows/f20-habit-buddies.mjs';
import * as f21 from './flows/f21-shared-goals.mjs';

const first14 = [f01, f02, f03, f04, f05, f06, f07, f08, f09, f10, f11, f12, f13, f14];
f15.others.push(...first14);

export const FLOWS = [...first14, f15, f16, f17, f18, f19, f20, f21].map((m) => ({ id: m.id, title: m.title, run: m.run }));
