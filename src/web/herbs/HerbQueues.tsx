import { useEffect, useState } from 'react';
import { getHerbManager } from '@modules/core/herbManagerProvider.ts';
import eventBus from '@modules/core/eventBus.ts';
import { HERB_APPLICATION_LABELS } from '@modules/data/herbApplicationQueue.ts';
import { Button } from '@web-ui/primitives';

export function HerbQueues() {
    const [state, setState] = useState(() => getHerbManager()?.getApplicationState());
    useEffect(() => {
        const refresh = () => setState(getHerbManager()?.getApplicationState());
        const off = eventBus.on('herbApplicationChanged', refresh);
        refresh();
        return off;
    }, []);
    if (!state) return <p className="popup-notice">Ładowanie kolejek ziół…</p>;
    return <div className="herb-queues">
        <p className="popup-notice">Jedna sztuka na kliknięcie, kolejno od A do Z. Zmęczenie pomija delionę. Zapas pochodzi z licznika woreczków (/ziola_buduj).</p>
        {state.queues.map(queue => <section className="herb-queue" key={queue.kind}>
            <div className="herb-queue__actions">
                <Button disabled={state.busy || !queue.next} onClick={() => void getHerbManager()?.applyNext(queue.kind)}>
                    {HERB_APPLICATION_LABELS[queue.kind]}
                </Button>
                <span>{queue.next ? `Następne: ${queue.next.replace(/_/g, ' ')}` : 'Brak dostępnych ziół'}</span>
                <Button disabled={state.busy || queue.entries.length < 2} onClick={() => getHerbManager()?.skipApplication(queue.kind)}>Pomiń</Button>
                <Button disabled={state.busy || !queue.next} onClick={() => getHerbManager()?.resetApplication(queue.kind)}>Reset</Button>
            </div>
            <ul className="herb-queue__entries">
                {queue.entries.map(entry => <li key={entry.herbId} className={entry.herbId === queue.next ? 'herb-queue__next' : undefined}>
                    <span className="herb-queue__marker">{entry.herbId === queue.next ? '→' : ''}</span>
                    {entry.herbId.replace(/_/g, ' ')} ({entry.count}) · {entry.action}
                </li>)}
            </ul>
        </section>)}
    </div>;
}
