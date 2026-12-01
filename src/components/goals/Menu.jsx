import React, { useEffect, useRef, useState } from 'react';
import { MoreHorizontal } from 'lucide-react';

/**
 * Small "⋯" popover menu. items: [{ label, icon?, onClick, danger?, hidden? }]
 * Closes on outside click and Escape. Clicks do not bubble to the card.
 */
const Menu = ({ items, label = 'More actions', align = 'right' }) => {
    const [open, setOpen] = useState(false);
    const ref = useRef(null);

    useEffect(() => {
        if (!open) return undefined;
        const onDown = (e) => { if (ref.current && !ref.current.contains(e.target)) setOpen(false); };
        const onKey = (e) => { if (e.key === 'Escape') setOpen(false); };
        document.addEventListener('mousedown', onDown);
        document.addEventListener('keydown', onKey);
        return () => {
            document.removeEventListener('mousedown', onDown);
            document.removeEventListener('keydown', onKey);
        };
    }, [open]);

    const visible = items.filter(i => !i.hidden);

    return (
        <div className="gl-menu" ref={ref} onClick={(e) => e.stopPropagation()}>
            <button
                type="button"
                className="tk-icon-btn"
                aria-label={label}
                aria-haspopup="menu"
                aria-expanded={open}
                onClick={() => setOpen(o => !o)}
            >
                <MoreHorizontal size={17} />
            </button>
            {open && (
                <div className={`gl-menu-pop align-${align}`} role="menu">
                    {visible.map((item) => (
                        <button
                            key={item.label}
                            type="button"
                            role="menuitem"
                            className={`gl-menu-item ${item.danger ? 'is-danger' : ''}`}
                            onClick={() => { setOpen(false); item.onClick(); }}
                        >
                            {item.icon}
                            <span>{item.label}</span>
                        </button>
                    ))}
                </div>
            )}
        </div>
    );
};

export default Menu;
