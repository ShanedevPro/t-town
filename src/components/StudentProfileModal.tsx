import ReactModal from 'react-modal';
import { useConvex } from 'convex/react';
import { useTranslation } from 'react-i18next';
import type { FunctionReturnType } from 'convex/server';
import { api } from '../../convex/_generated/api';
import { CharacterSetupForm } from './entry/CharacterSetupForm';
import type { CharacterProfileFields } from '../../shared/characterProfile';
import { INVITED_GUEST_AFFILIATION_ID, invitedGuestLabel } from '../../shared/schoolRegistry';

export type StudentProfileFormState = Omit<CharacterProfileFields, 'stage' | 'portraitUrl'> & {
  portraitId?: string;
  entryYear: number;
  studentStage: string;
  universityId: string;
  residentialCollege: string;
  disciplineFaction: string;
};
type Props = {
  isOpen: boolean;
  options: FunctionReturnType<typeof api.campus.getStudentProfileOptions> | undefined;
  existingProfile:
    | (Omit<Partial<StudentProfileFormState>, 'profileRole' | 'gender' | 'staffRole'> & {
        profileRole?: string;
        gender?: string;
        staffRole?: string;
      })
    | null
    | undefined;
  onRequestClose: () => void;
  onSave: (profile: StudentProfileFormState) => Promise<void>;
};
export default function StudentProfileModal({
  isOpen,
  options,
  existingProfile,
  onRequestClose,
  onSave,
}: Props) {
  const convex = useConvex();
  const { i18n } = useTranslation();
  if (!options) return null;
  const school = options.universityTowns.find(
    (row) => row.universityId === existingProfile?.universityId,
  );
  return (
    <ReactModal
      isOpen={isOpen}
      onRequestClose={onRequestClose}
      ariaHideApp={false}
      contentLabel={i18n.resolvedLanguage?.startsWith('zh') ? '编辑角色' : 'Edit character'}
      style={{
        overlay: { zIndex: 40, backgroundColor: 'rgba(20,16,12,.75)' },
        content: { inset: '4vh 3vw', padding: 0, background: 'transparent', border: 0 },
      }}
    >
      {isOpen && (
        <CharacterSetupForm
          key={existingProfile?.nickname ?? 'new'}
          editing
          initial={
            existingProfile
              ? {
                  ...existingProfile,
                  profileRole: existingProfile.profileRole as CharacterProfileFields['profileRole'],
                  gender: existingProfile.gender as CharacterProfileFields['gender'],
                  staffRole: existingProfile.staffRole as CharacterProfileFields['staffRole'],
                  stage: existingProfile.studentStage,
                }
              : undefined
          }
          schoolName={options.homeUniversityId === INVITED_GUEST_AFFILIATION_ID
            ? invitedGuestLabel(i18n.resolvedLanguage ?? 'en') : school?.displayName ?? 'T-Town'}
          email=""
          onBack={onRequestClose}
          onUpload={(bytes, crop) => convex.action(api.profilePortraits.upload, { bytes, crop })}
          onSave={async (fields) => {
            await onSave({
              ...fields,
              entryYear: existingProfile?.entryYear ?? new Date().getFullYear(),
              studentStage: fields.stage,
              universityId: existingProfile?.universityId ?? 'thu_town',
              residentialCollege: existingProfile?.residentialCollege ?? '',
              disciplineFaction: 'unspecified',
            });
          }}
        />
      )}
    </ReactModal>
  );
}
