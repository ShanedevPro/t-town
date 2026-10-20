import { useTranslation } from 'react-i18next';
import { Modal, ModalName } from './shared';
import { type CampusIdentityArgs } from './campusIdentity';

/** Notices remain a menu surface; retired council news is never loaded here. */
export function BulletinPanel({
  setModal,
}: {
  universityId: string;
  setModal: (modal: ModalName) => void;
  campusIdentityArgs: CampusIdentityArgs;
}) {
  const { t, i18n } = useTranslation();
  return (
    <Modal
      title={t('gameShell.bulletin.title')}
      onClose={() => setModal(null)}
      testId="webgame-modal-bulletin"
    >
      <p role="status" className="text-[#65412a]">
        {i18n.resolvedLanguage?.startsWith('zh') ? '暂无公告' : 'No announcements yet.'}
      </p>
    </Modal>
  );
}
