import React, { useState } from 'react';
import { X, Key, CheckCircle, AlertCircle, ExternalLink, Sparkles } from 'lucide-react';
import { getApiKey, setApiKey, clearApiKey, validateApiKey } from '../../api/apiKeyManager';
import { triggerHaptic } from '../../utils/haptics';

interface ApiKeyModalProps {
  isOpen: boolean;
  onClose: () => void;
  onKeyUpdated: () => void;
}

export const ApiKeyModal: React.FC<ApiKeyModalProps> = ({ isOpen, onClose, onKeyUpdated }) => {
  const currentKey = getApiKey();
  const [inputKey, setInputKey] = useState(currentKey);
  const [isValidating, setIsValidating] = useState(false);
  const [status, setStatus] = useState<'idle' | 'valid' | 'invalid'>('idle');
  const [errorMessage, setErrorMessage] = useState('');

  if (!isOpen) return null;

  const handleSave = async () => {
    triggerHaptic('light');
    if (!inputKey.trim()) {
      clearApiKey();
      setStatus('idle');
      onKeyUpdated();
      onClose();
      return;
    }

    setIsValidating(true);
    setStatus('idle');
    setErrorMessage('');

    const valid = await validateApiKey(inputKey.trim());
    setIsValidating(false);

    if (valid) {
      setApiKey(inputKey.trim());
      setStatus('valid');
      setTimeout(() => {
        onKeyUpdated();
        onClose();
      }, 500);
    } else {
      setStatus('invalid');
      setErrorMessage('The API key could not be validated with YouTube Data API v3.');
    }
  };

  const handleUseCurated = () => {
    triggerHaptic('light');
    clearApiKey();
    setInputKey('');
    setStatus('idle');
    onKeyUpdated();
    onClose();
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/80 backdrop-blur-sm animate-fade-in">
      <div 
        className="relative w-full max-w-md max-h-[90dvh] overflow-y-auto bg-[#222222] border border-[#333333] rounded-[18px] p-5 sm:p-6 shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="flex items-center justify-between pb-3 border-b border-[#2e2e2e]">
          <div className="flex items-center gap-2">
            <Key className="w-4 h-4 text-[#FF5F1F]" />
            <h3 className="text-base font-semibold text-[#F2F2F2]">YouTube API Key</h3>
          </div>
          <button
            onClick={() => {
              triggerHaptic('selection');
              onClose();
            }}
            className="p-1 rounded-full text-[#A0A0A0] hover:text-[#F2F2F2] hover:bg-[#292929] transition-colors"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Content */}
        <div className="mt-4 space-y-4">
          <p className="text-xs text-[#A0A0A0] leading-relaxed">
            Yume uses the official <strong className="text-[#F2F2F2]">YouTube Data API v3</strong> for live search and video feeds. You can provide your own key, or continue using the built-in curated editorial library.
          </p>

          <div>
            <label className="block text-xs font-medium text-[#F2F2F2] mb-1.5">
              API Key
            </label>
            <input
              type="text"
              value={inputKey}
              onChange={(e) => {
                setInputKey(e.target.value);
                setStatus('idle');
              }}
              placeholder="AIzaSy..."
              className="w-full bg-[#191919] border border-[#333333] rounded-xl px-3.5 py-2.5 text-xs text-[#F2F2F2] placeholder-[#A0A0A0]/40 focus:outline-none focus:border-[#FF5F1F] transition-colors"
            />
          </div>

          {status === 'valid' && (
            <div className="flex items-center gap-2 text-xs text-emerald-400">
              <CheckCircle className="w-4 h-4" />
              <span>Key validated successfully!</span>
            </div>
          )}

          {status === 'invalid' && (
            <div className="flex items-center gap-2 text-xs text-[#FF5F1F]">
              <AlertCircle className="w-4 h-4 shrink-0" />
              <span>{errorMessage}</span>
            </div>
          )}

          {/* Help box */}
          <div className="bg-[#191919] p-3 rounded-xl border border-[#2e2e2e] text-[11px] text-[#A0A0A0] space-y-1.5">
            <div className="flex items-center justify-between text-[#F2F2F2] font-medium">
              <span>How to get a free API key:</span>
              <a
                href="https://console.cloud.google.com/apis/credentials"
                target="_blank"
                rel="noreferrer"
                className="text-[#FF5F1F] hover:underline flex items-center gap-0.5"
              >
                <span>Google Console</span>
                <ExternalLink className="w-3 h-3" />
              </a>
            </div>
            <ol className="list-decimal list-inside space-y-0.5 text-[#A0A0A0]/80">
              <li>Create a project in Google Cloud Console.</li>
              <li>Enable "YouTube Data API v3".</li>
              <li>Create an API Key and paste it above.</li>
            </ol>
          </div>
        </div>

        {/* Actions */}
        <div className="mt-6 flex items-center justify-between gap-3 pt-3 border-t border-[#2e2e2e]">
          <button
            type="button"
            onClick={handleUseCurated}
            className="flex items-center gap-1.5 px-3 py-2 rounded-xl text-xs font-medium text-[#A0A0A0] hover:text-[#F2F2F2] transition-colors"
          >
            <Sparkles className="w-3.5 h-3.5" />
            <span>Use Curated Mode</span>
          </button>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={onClose}
              className="px-3.5 py-2 rounded-xl text-xs font-medium text-[#A0A0A0] hover:bg-[#292929] transition-colors"
            >
              Cancel
            </button>
            <button
              type="button"
              onClick={handleSave}
              disabled={isValidating}
              className="px-4 py-2 rounded-xl text-xs font-semibold bg-[#FF5F1F] hover:bg-[#e65115] text-white shadow-sm transition-all disabled:opacity-50"
            >
              {isValidating ? 'Validating...' : 'Save & Connect'}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
