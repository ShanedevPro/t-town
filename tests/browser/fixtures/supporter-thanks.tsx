import { INITIAL_SUPPORTERS } from '../../../data/initialSupporters';
import React, { useState } from 'react';
import { createRoot } from 'react-dom/client';
import { Stage, Container } from '@pixi/react';
import { SponsorBoardSprite } from '../../../src/components/SponsorBoardSprite';
import { SponsorPanel } from '../../../src/components/game-shell/SponsorPanel';
import type { ModalName } from '../../../src/components/game-shell/shared';
import '../../../src/index.css';
import i18n from '../../../src/i18n';
const params = new URLSearchParams(location.search);
void i18n.changeLanguage(params.get('lang') || 'zh');
function Review() {
  const [modal, setModal] = useState<ModalName>('sponsors');
  return (
    <main
      className="webgame-app"
      style={{ minHeight: '100dvh', background: '#263e30', padding: 24 }}
    >
      <button onClick={() => setModal('sponsors')}>Open blackboard</button>
      <Stage width={280} height={240} options={{ backgroundColor: 0x71874b, antialias: false }}>
        <Container x={140 - 34 * 32 * 2} y={170 - 10.5 * 32 * 2} scale={2}>
          <SponsorBoardSprite
            universityId="thu_town"
            tileDim={32}
            onOpen={() => setModal('sponsors')}
          />
        </Container>
      </Stage>
      {modal === 'sponsors' && (
        <SponsorPanel
          setModal={setModal}
          state={{
            status: params.get('state') === 'error' ? 'error' : 'ready',
            campaigns:
              params.get('state') === 'empty'
                ? []
                : INITIAL_SUPPORTERS.map((item) => ({
                    id: item.id,
                    sponsorName: item.name[params.get('lang') === 'en' ? 'en' : 'zh'],
                    headline: item.introduction[params.get('lang') === 'en' ? 'en' : 'zh'],
                    body: item.contribution[params.get('lang') === 'en' ? 'en' : 'zh'],
                    ctaUrl: item.website,
                    artworkUrl: item.logo,
                    startsAt: 0,
                    endsAt: Number.MAX_SAFE_INTEGER,
                  })),
          }}
        />
      )}
    </main>
  );
}
const root = createRoot(document.getElementById('root')!);
root.render(<Review />);
if (import.meta.hot) import.meta.hot.dispose(() => root.unmount());
