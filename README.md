# Shuuchuu 集中

### Focus on what matters. Grow a little every day.

![Version](https://img.shields.io/badge/version-0.9.0--beta.1-blue.svg) ![Platform](https://img.shields.io/badge/platform-Windows-lightgrey.svg) ![Price](https://img.shields.io/badge/price-free-brightgreen.svg) ![Offline](https://img.shields.io/badge/works-offline-orange.svg) ![License](https://img.shields.io/badge/license-MIT-green.svg)

**Shuuchuu** (集中, Japanese for *concentration*) is a free desktop app that puts your tasks, goals, habits, focus timer, notes and private diary in one calm place. You do not need an account, and you do not need an internet connection.

Stop juggling five apps. Open Shuuchuu, see your day, and start.

> **Try it today:** download the installer, open the app, and press **Start** on the Today screen. You will be focusing in under a minute.

---

## Why you will like it

| | |
|---|---|
| **One app, not five** | Tasks, calendar, goals, habits, notes, diary and a focus timer all talk to each other. |
| **Private by default** | Your data lives on your PC. No sign-up. Your diary is end-to-end encrypted if you ever choose to sync it. |
| **Works offline** | Planes, trains, bad Wi-Fi. Everything still works. |
| **Free** | No trial, no paywall. |
| **Feels good to use** | Soft animations, quiet celebrations, a cozy garden and room you grow by getting things done. |

---

## Everything inside

### 🌅 Today: your day at a glance
- A **Now card** that tells you what to do next, so you never stare at a blank page.
- A **day strip** with your tasks and events in order.
- **Close your day**: a short evening ritual to wrap up, move what is left, and rest easy.
- A gentle **Arrival** each morning: take a breath, set your intention, pick your first action. Once a day, never nagging.

### ✅ Tasks: plan it, then do it
- Categories with their own icons, priorities, due dates and time estimates.
- A **Today's focus** list so you pick the few things that count.
- One-tap **reschedule**, smart nudges for what is slipping, and progress you can see.
- Fast date-and-time picker, drag and drop, and **Undo** on every small delete.

### ⏱️ Focus: deep work, protected
- A Pomodoro-style timer shown as a **sand hourglass**.
- Link a session to a task and watch the sand run.
- **Mini mode**: a small floating timer that stays out of your way.
- **Focus music** built into the app: soft rain and **8 lo-fi beats**, all generated on your PC with no downloads. You can also play your own MP3s.
- Eye-rest reminders, a quiet companion line while you work, and a session-end card that celebrates what you did.
- Optional focus rules to keep distractions away.

### 📅 Calendar: see your time
- Day, week, month and agenda views.
- Drag to create or move events. Repeats, overlap handling, and a **Find a time** helper.
- Quick-add by typing plain text such as "Dentist tomorrow 3pm".
- Indian holidays built in. Your tasks show up on the calendar too.

### 🎯 Goals: big dreams, small steps
- Break a goal into **phases and steps**, with a timeline and a journey path.
- A **pace forecast** tells you if you are on track, and spots stalled goals early.
- Cover banners, colours and icons so each goal feels like yours.
- Goals plan. Tasks do. Your steps flow into your day.

### 🌱 Habits: small things that stick
- A **never-miss-twice** streak that forgives a slip and keeps you going.
- Habit strength, flexible schedules and a year heatmap.
- Idea cards to help you start good habits.
- A growing sprout for every habit.

### 📝 Notes: capture without friction
- A rich editor with sketching built in.
- A **global hotkey** quick-capture window that opens over any app.
- A **Sort inbox** to file loose thoughts later.
- Export any note to PDF.

### 📖 Diary: yours alone
- A private journal with moods and stickers.
- **PIN lock** and strong encryption. The diary is encrypted before it can leave your PC.
- Beautiful PDF export of your entries.

### 💚 Wellness: look after yourself
- Short, calm articles with **read-aloud narration** that works offline.
- Breathing and evening-routine tools that remember where you stopped.

### 🏆 Momentum: get rewarded for real progress
- Earn **coins, levels, streaks, quests and badges** from what you actually do.
- Daily caps keep it honest, so you cannot grind your way to a reward.
- A "since last time" reveal when you come back.
- Spend your coins in two cozy 3D games:
  - **Cozy Room**: decorate your own little room with furniture.
  - **Cozy Garden**: plant seeds, water them and watch them grow. Pick what you grow and bring it home.
- Switch it all off in Settings if you prefer a plain app.

### 🌳 Grove: grow with friends *(optional)*
- Add friends with a simple code.
- **Habit buddies**: see each other's check-ins and keep each other going.
- **Shared goals**: invite people, assign steps and finish together.
- No coins and no ranking. Just encouragement. Off until you turn it on.

### ☁️ Sync across devices *(optional)*
- Sign in only if you want your data on more than one device.
- Your diary only ever leaves your PC as ciphertext, locked with a passphrase that only you hold.

### 🎨 Make it yours
- Accent themes, light and dark modes, and 12 animated mascot avatars.
- A **Command palette** (`Ctrl+K`) to jump anywhere or do anything.
- `Ctrl+1` to `Ctrl+9` to switch sections. A sidebar that can be a slim rail or fully expanded.
- A guided **Welcome and quick tour** for new users.
- Every setting is searchable.

### ✨ Coming soon
- **AI helpers** that can plan with you and take actions, always asking before they change anything.
- **Extensions** for the tools you already use.

---

## Try it in 3 minutes

1. **Install** Shuuchuu on Windows and open it.
2. **Add one task** you have been putting off. Give it a time estimate.
3. **Press Focus** and start a 25-minute session with soft rain playing.
4. **Create a habit** that takes two minutes. Check it off.
5. **Write one line** in your diary.
6. Open **Momentum** and see what you earned.

That is it. You have just had a Shuuchuu day.

---

## Get Shuuchuu

**Windows installer:** build it yourself (below), or grab the latest `Shuuchuu-Setup-<version>.exe` from the Releases page.

### Build from source

You need [Node.js](https://nodejs.org/) 18 or newer.

```bash
git clone https://github.com/yourusername/shuuchuu.git
cd shuuchuu
npm install
npm run electron:dev      # run the desktop app with hot reload
npm run electron:build    # build the Windows installer into dist/
```

More detail is in [requirements.md](requirements.md).

---

## Built with

Electron, React, Vite, SQLite (`sql.js`), Three.js for the cozy games, TipTap for notes, and Supabase for optional sign-in and sync. Everything runs offline first.

## For contributors

- [Phase One Plan](docs/phase-one/PLAN.md): what we are building, and why.
- [Phase One Checklist](docs/phase-one/TODO.md): the build order.
- [CLAUDE.md](CLAUDE.md): project layout, rules and known issues.
- Smoke tests: `npm run test:smoke`

Contributions are welcome. Fork, branch, commit, and open a pull request.

## License

MIT. See [LICENSE](LICENSE).

---

**Ready to focus?** Install Shuuchuu, add your first task, and start your first session today. 集中
