import type { CSSProperties } from 'react';
import { ArrowLeft } from '@phosphor-icons/react';
import {
  findResident,
  getResidentDisplayName,
  type CampusNpcDescription,
} from '../../../data/campusResidents';
import { getGovernanceNpcDisplayCopy, type GameShellLanguage } from './copy';
import { Modal } from './shared';
import { ResidentFace } from './ResidentShowcase';
import { ChatSticker } from './ChatExtras';
import { stickerMeaning } from '../../../data/chatStickers';

type Props = {
  contact: CampusNpcDescription;
  language: GameShellLanguage;
  panelStyle: CSSProperties;
  onClose: () => void;
};
export function QQProfile({ contact, language, panelStyle, onClose }: Props) {
  const resident = findResident(contact.role);
  const copy = getGovernanceNpcDisplayCopy(contact.role, language);
  const zh = language === 'zh';
  const pronoun = ['resident:tangmi', 'resident:linxing', 'resident:lin-daiyu'].includes(
    contact.role,
  )
    ? '她'
    : '他';
  return (
    <Modal
      title={zh ? '人物资料' : 'Profile'}
      onClose={onClose}
      panelStyle={panelStyle}
      dialogClassName="qq-supporting-dialog"
      overlayClassName="qq-supporting-overlay"
      panelClassName="qq-supporting-modal qq-profile-modal"
      testId="webgame-chat-profile"
      headerLeading={
        <button className="qq-support-back" onClick={onClose}>
          <ArrowLeft size={20} />
          {zh ? '返回聊天' : 'Back to chat'}
        </button>
      }
    >
      <div data-testid="resident-about" className="qq-profile-content">
        <div className="qq-support-identity">
          <ResidentFace role={contact.role} name={contact.name} />
          <div>
            <strong>{resident?.fullName ?? contact.name}</strong>
            <span>{copy.label}</span>
          </div>
        </div>
        <dl className="qq-profile-facts">
          {resident && (
            <>
              <div>
                <dt>{zh ? '性格类型' : 'Personality'}</dt>
                <dd>{resident.mbti}</dd>
              </div>
              <div>
                <dt>{zh ? '星座' : 'Zodiac'}</dt>
                <dd>{resident[language].zodiac}</dd>
              </div>
            </>
          )}
        </dl>
        {resident && (
          <section>
            <h3>{zh ? `一句话认识${pronoun}` : 'In one sentence'}</h3>
            <p>{resident[language].personalityLine}</p>
          </section>
        )}
        <section>
          <h3>{zh ? '人物介绍' : 'About this resident'}</h3>
          <p>{copy.bio}</p>
        </section>
        <div className="qq-support-footer">
          <button className="qq-button qq-button-primary" onClick={onClose}>
            {zh ? '返回聊天' : 'Back to chat'}
          </button>
        </div>
      </div>
    </Modal>
  );
}

type HistoryMessage = {
  _id: string;
  author: string;
  authorName: string;
  text: string;
  createdAt: number;
  stickerId?: string;
};
export function QQHistory({
  contact,
  language,
  panelStyle,
  onClose,
  messages,
}: Props & { messages?: HistoryMessage[] }) {
  const zh = language === 'zh';
  return (
    <Modal
      title={zh ? '聊天记录' : 'Chat history'}
      titleContent={
        <>
          <span className="qq-desktop-title">
            {zh ? `聊天记录 · ${contact.name}` : `Chat history · ${contact.name}`}
          </span>
          <span className="qq-mobile-title">{zh ? '聊天记录' : 'Chat history'}</span>
        </>
      }
      onClose={onClose}
      panelStyle={panelStyle}
      dialogClassName="qq-supporting-dialog"
      overlayClassName="qq-supporting-overlay"
      panelClassName="qq-supporting-modal qq-history-modal"
      testId="webgame-chat-history"
      headerLeading={
        <button className="qq-support-back" onClick={onClose}>
          <ArrowLeft size={20} />
          {zh ? '返回聊天' : 'Back to chat'}
        </button>
      }
    >
      <div className="qq-support-identity">
        <ResidentFace role={contact.role} name={contact.name} />
        <div>
          <strong>{contact.name}</strong>
          <span>{zh ? '已保存的聊天记录 · 只读' : 'Saved transcript · Read only'}</span>
        </div>
      </div>
      <div
        className="qq-history-transcript"
        tabIndex={0}
        role="region"
        aria-label={zh ? '已保存的聊天记录' : 'Saved transcript'}
      >
        {messages === undefined && <p role="status">{zh ? '正在加载…' : 'Loading…'}</p>}
        {messages?.length === 0 && <p>{zh ? '还没有聊天记录。' : 'No saved messages yet.'}</p>}
        {messages?.map((message, index) => (
          <div key={message._id}>
            {(index === 0 ||
              new Date(message.createdAt).toDateString() !==
                new Date(messages[index - 1].createdAt).toDateString()) && (
              <div className="ttown-chat-time-separator">
                <span>
                  {new Date(message.createdAt).toLocaleDateString(zh ? 'zh-CN' : 'en-GB', {
                    year: 'numeric',
                    month: 'long',
                    day: 'numeric',
                  })}
                </span>
              </div>
            )}
            <div className="qq-history-message">
              <div className="qq-message-meta" data-player={message.author === 'student'}>
                <strong>
                  {getResidentDisplayName(
                    message.author === 'npc' ? contact.role : undefined,
                    message.authorName,
                  )}
                </strong>
                <time>
                  {new Date(message.createdAt).toLocaleTimeString(
                    language === 'zh' ? 'zh-CN' : 'en-GB',
                    { hour: '2-digit', minute: '2-digit', hour12: false },
                  )}
                </time>
              </div>
              {message.text !== stickerMeaning(message.stickerId) && <p>{message.text}</p>}
              {message.stickerId && <ChatSticker id={message.stickerId} language={language} />}
            </div>
          </div>
        ))}
      </div>
      <div className="qq-support-footer">
        <span className="qq-history-readonly">{zh ? '仅供查看' : 'Read only'}</span>
        <button className="qq-button" onClick={onClose}>
          {zh ? '返回聊天' : 'Back to chat'}
        </button>
      </div>
    </Modal>
  );
}
