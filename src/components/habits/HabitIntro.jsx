import React, { useEffect, useState } from 'react';
import Modal from '../Modal';

/*
 * HABIT-1: skippable intro slides on habit psychology (after Atomic Habits).
 * Shown on the first visit; reopen from "How habits work".
 */
const SLIDES = [
    {
        emoji: '🔁',
        title: 'A habit is a shortcut',
        body: 'It is something you do so often that your brain runs it on autopilot. That takes repetition, not willpower. Most habits take about two months to feel automatic.',
        tip: 'Shuuchuu shows this as habit strength, growing toward "Automatic".',
    },
    {
        emoji: '⚙️',
        title: 'Every habit has a loop',
        body: 'Cue → craving → action → reward. Make the cue obvious, the action easy, and the reward immediate, and the loop repeats itself.',
        tip: 'Tie each habit to something you already do: "After I pour my coffee, I will read 1 page."',
    },
    {
        emoji: '🌱',
        title: 'Start smaller than feels useful',
        body: 'A two-minute version is hard to skip. Showing up every day matters more than doing a lot once. You can always do more; the habit is the showing up.',
        tip: 'Missed a day? Normal. The only rule: never miss twice.',
    },
    {
        emoji: '🔄',
        title: "Bad habits aren't deleted, they're replaced",
        body: 'The urge comes anyway. What changes is what you do with it. Pick a good action for the moment the urge hits, and repeat it until it takes over.',
        tip: 'Shuuchuu only tracks the good habit you swap in, never the bad one.',
    },
];

const HabitIntro = ({ isOpen, onClose }) => {
    const [i, setI] = useState(0);
    useEffect(() => { if (isOpen) setI(0); }, [isOpen]);
    const s = SLIDES[i];
    const last = i === SLIDES.length - 1;

    return (
        <Modal isOpen={isOpen} onClose={onClose} title="How habits work" maxWidth="520px">
            <div className="hb-intro" onKeyDown={(e) => {
                if (e.key === 'ArrowRight' && !last) setI(i + 1);
                if (e.key === 'ArrowLeft' && i > 0) setI(i - 1);
            }} tabIndex={-1}>
                <div className="hb-intro-slide" key={i}>
                    <span className="hb-intro-emoji">{s.emoji}</span>
                    <h3>{s.title}</h3>
                    <p>{s.body}</p>
                    <p className="hb-intro-tip">{s.tip}</p>
                </div>
                <div className="hb-intro-dots" role="tablist" aria-label="Slides">
                    {SLIDES.map((_, j) => (
                        <button key={j} type="button" role="tab" aria-selected={i === j} aria-label={`Slide ${j + 1}`} className={i === j ? 'is-on' : ''} onClick={() => setI(j)} />
                    ))}
                </div>
                <div className="gl-wiz-foot">
                    <button type="button" className="tk-btn tk-btn-quiet" onClick={onClose}>Skip</button>
                    <div className="gl-wiz-foot-right">
                        {i > 0 && <button type="button" className="tk-btn tk-btn-ghost" onClick={() => setI(i - 1)}>Back</button>}
                        <button type="button" className="tk-btn tk-btn-primary tk-btn-lg" onClick={() => (last ? onClose() : setI(i + 1))} autoFocus>
                            {last ? "Let's build one" : 'Next'}
                        </button>
                    </div>
                </div>
            </div>
        </Modal>
    );
};

export default HabitIntro;
