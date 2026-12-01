/*
 * Starter habits and replacement ideas (offline). Used by the habit builder.
 * Every habit has a two-minute version and a suggested cue.
 */

export const IDENTITIES = [
    'reads every day',
    'moves their body',
    'stays calm',
    'learns something new',
    'takes care of their health',
    'keeps a tidy space',
    'creates things',
    'is good with money',
    'sleeps well',
    'stays in touch with people',
];

export const ANCHORS = [
    'wake up',
    'pour my morning coffee',
    'brush my teeth',
    'have breakfast',
    'sit down at my desk',
    'finish lunch',
    'get home',
    'finish dinner',
    'get into bed',
];

export const LIBRARY = [
    { emoji: '📚', color: 'blue', title: 'Read', tiny: 'Read 1 page', full: 'Read for 20 minutes', identity: 'reads every day', cue: 'get into bed', time: 'evening' },
    { emoji: '🧘', color: 'violet', title: 'Meditate', tiny: 'Take 3 slow breaths', full: 'Meditate for 10 minutes', identity: 'stays calm', cue: 'wake up', time: 'morning' },
    { emoji: '💧', color: 'teal', title: 'Drink water', tiny: 'Drink one glass of water', full: 'Drink 8 glasses today', identity: 'takes care of their health', cue: 'wake up', time: 'morning' },
    { emoji: '🏃', color: 'green', title: 'Exercise', tiny: 'Put on my workout clothes', full: 'Work out for 30 minutes', identity: 'moves their body', cue: 'get home', time: 'evening' },
    { emoji: '🚶', color: 'green', title: 'Walk', tiny: 'Walk to the end of the street', full: 'Walk for 20 minutes', identity: 'moves their body', cue: 'finish lunch', time: 'afternoon' },
    { emoji: '✍️', color: 'amber', title: 'Journal', tiny: 'Write one sentence', full: 'Write a page', identity: 'creates things', cue: 'finish dinner', time: 'evening' },
    { emoji: '🗣️', color: 'rose', title: 'Practice a language', tiny: 'Learn one word', full: 'Do a 15-minute lesson', identity: 'learns something new', cue: 'pour my morning coffee', time: 'morning' },
    { emoji: '🧹', color: 'slate', title: 'Tidy up', tiny: 'Put away one thing', full: 'Tidy for 10 minutes', identity: 'keeps a tidy space', cue: 'finish dinner', time: 'evening' },
    { emoji: '💰', color: 'amber', title: 'Track spending', tiny: 'Write down today’s spending', full: 'Review my budget', identity: 'is good with money', cue: 'get into bed', time: 'evening' },
    { emoji: '😴', color: 'violet', title: 'Wind down', tiny: 'Put my phone on the charger outside the bedroom', full: 'Screens off 1 hour before bed', identity: 'sleeps well', cue: 'brush my teeth', time: 'evening' },
    { emoji: '💪', color: 'coral', title: 'Stretch', tiny: 'Do one stretch', full: 'Stretch for 10 minutes', identity: 'moves their body', cue: 'sit down at my desk', time: 'morning' },
    { emoji: '📞', color: 'rose', title: 'Reach out', tiny: 'Send one message to a friend', full: 'Call someone I care about', identity: 'stays in touch with people', cue: 'finish lunch', time: 'afternoon' },
];

/*
 * Break-a-bad-habit (D-10): the urge becomes the cue for a good replacement.
 * Matched by keywords in what the user types; GENERIC is the fallback.
 */
export const REPLACEMENTS = [
    { match: /scroll|phone|instagram|reels|tiktok|youtube|social/i, ideas: ['Read 1 page of a book', 'Take 3 slow breaths', 'Write one line in my journal', 'Stand up and stretch'] },
    { match: /snack|junk|sugar|sweets|chips|eat/i, ideas: ['Drink a glass of water', 'Eat a piece of fruit', 'Go for a 2-minute walk', 'Chew gum'] },
    { match: /smok|vape|cigar/i, ideas: ['Take 10 deep breaths', 'Drink a glass of water', 'Go for a 2-minute walk', 'Chew gum'] },
    { match: /procrast|delay|put off|avoid/i, ideas: ['Work on it for 2 minutes', 'Write the very next step', 'Start a 5-minute focus timer'] },
    { match: /late|sleep|stay up|bed/i, ideas: ['Put my phone on the charger outside the bedroom', 'Read 1 page in bed', 'Dim the lights'] },
    { match: /nail|bite|pick/i, ideas: ['Squeeze a stress ball', 'Put on hand cream', 'Clasp my hands for 10 seconds'] },
    { match: /game|gaming|binge|netflix|tv|series/i, ideas: ['Go for a 2-minute walk', 'Read 1 page', 'Tidy one thing'] },
    { match: /coffee|caffeine|soda|cola/i, ideas: ['Drink a glass of water', 'Make a herbal tea'] },
];
export const GENERIC_REPLACEMENTS = ['Take 3 slow breaths', 'Drink a glass of water', 'Go for a 2-minute walk', 'Write one line about how I feel'];

export const replacementIdeas = (urge) => {
    const hit = REPLACEMENTS.find(r => r.match.test(urge || ''));
    return hit ? hit.ideas : GENERIC_REPLACEMENTS;
};
