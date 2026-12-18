import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import { useEffect } from 'react';
import { createPortal } from 'react-dom';
import { X } from 'lucide-react';
import { useCreateHousehold } from '../hooks/api/useHouseholds';
import { useToastContext } from '../context/ToastContext';
import { useI18n } from '../context/I18nContext';
import { analyticsHelpers } from '../utils/analytics';
import { getErrorMessage } from '../utils/apiError';

type CreateHouseholdFormData = { name: string };

interface CreateHouseholdModalProps {
  isOpen: boolean;
  onClose: () => void;
}

export function CreateHouseholdModal({ isOpen, onClose }: CreateHouseholdModalProps) {
  const { success, error: showError } = useToastContext();
  const { t } = useI18n();
  const createHousehold = useCreateHousehold();

  const createHouseholdSchema = z.object({
    name: z.string().min(1, t.nameRequired).max(100, t.nameTooLong),
  });

  const {
    register,
    handleSubmit,
    formState: { errors, isSubmitting },
    reset,
  } = useForm<CreateHouseholdFormData>({
    resolver: zodResolver(createHouseholdSchema),
  });

  const onSubmit = async (data: CreateHouseholdFormData) => {
    try {
      const newHousehold = await createHousehold.mutateAsync(data);
      success(t.sharedHouseholdCreated);
      
      // Track analytics
      analyticsHelpers.logHouseholdCreated();
      
      // Save the new household to localStorage and switch to it immediately
      // The custom event will trigger useDefaultHousehold to update automatically
      if (newHousehold?.id) {
        const { saveHouseholdToLocalStorage } = await import('../utils/householdStorage');
        saveHouseholdToLocalStorage(newHousehold.id, newHousehold.name, 'OWNER');
        // No reload needed - React Query will refetch automatically when householdId changes
        // The TransactionsContext will use the new householdId from useDefaultHousehold
      }
      
      reset();
      onClose();
    } catch (error) {
      const errorMessage = getErrorMessage(error, t.errorCreatingSharedHousehold);
      showError(errorMessage);
    }
  };

  // Prevenir scroll do body quando modal estiver aberto
  useEffect(() => {
    if (!isOpen) return;
    
    const originalStyle = window.getComputedStyle(document.body).overflow;
    document.body.style.overflow = 'hidden';
    
    const handleEscape = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        onClose();
      }
    };
    window.addEventListener('keydown', handleEscape);
    
    return () => {
      document.body.style.overflow = originalStyle;
      window.removeEventListener('keydown', handleEscape);
    };
  }, [isOpen, onClose]);

  if (!isOpen) return null;

  const handleBackdropClick = (e: React.MouseEvent<HTMLDivElement>) => {
    if (e.target === e.currentTarget) {
      onClose();
    }
  };

  // Renderizar no portal para aparecer no root
  return createPortal(
    <div className="fixed inset-0 z-[60] overflow-y-auto" onClick={handleBackdropClick}>
          {/* Backdrop */}
          <div 
            className="fixed inset-0 bg-black/40 animate-fade-in transition-opacity duration-300 ease-out" 
            aria-hidden="true"
          />

          {/* Scrollable Container */}
          <div className="flex min-h-full items-center justify-center p-4">
            {/* Modal Card */}
            <div 
              className="relative w-full sm:w-[500px] max-w-lg p-6 border rounded-lg bg-white dark:bg-gray-900 border-gray-100 dark:border-gray-800 animate-slide-in-bottom"
              onClick={(e) => e.stopPropagation()}
            >
              {/* Header */}
              <div className="flex items-center justify-between mb-6 pb-6 border-b border-gray-100 dark:border-gray-800">
                <h3 className="text-lg font-light tracking-tight text-gray-900 dark:text-white">
                  {t.createSharedHousehold}
                </h3>
                <button
                  onClick={onClose}
                  className="text-gray-400 dark:text-gray-500 hover:opacity-70 transition-opacity p-1"
                  aria-label={t.closeModal}
                >
                  <X className="h-5 w-5" aria-hidden="true" />
                </button>
              </div>

              {/* Content */}
              <form onSubmit={handleSubmit(onSubmit)} className="space-y-4">
                <div>
                  <label htmlFor="name" className="block text-sm font-light text-gray-500 dark:text-gray-400 mb-2">
                    {t.householdNameLabel}
                  </label>
                  <input
                    {...register('name')}
                    type="text"
                    id="name"
                    className="w-full px-3 py-2.5 border border-gray-200 dark:border-gray-800 rounded-lg bg-white dark:bg-gray-900 text-gray-900 dark:text-white focus:outline-none focus:border-primary-500 dark:focus:border-primary-500 font-light tracking-tight"
                    placeholder={t.householdNamePlaceholder}
                    autoFocus
                  />
                  {errors.name && (
                    <p className="mt-1 text-sm font-light text-red-500 dark:text-red-400">{errors.name.message}</p>
                  )}
                </div>

                <div className="border border-blue-200 dark:border-blue-800 rounded-lg p-3">
                  <p className="text-sm font-light text-blue-600 dark:text-blue-400">
                    {t.youCanInviteAnotherPerson}
                  </p>
                </div>

                <div className="flex justify-end space-x-3 pt-6 border-t border-gray-100 dark:border-gray-800">
                  <button
                    type="button"
                    onClick={onClose}
                    className="px-4 py-2.5 text-sm font-light tracking-tight text-gray-900 dark:text-white bg-white dark:bg-gray-900 border border-gray-200 dark:border-gray-800 rounded-lg hover:opacity-70 transition-opacity"
                  >
                    {t.cancel}
                  </button>
                  <button
                    type="submit"
                    disabled={isSubmitting}
                    className="px-4 py-2.5 text-sm font-light tracking-tight text-white bg-primary-600 dark:bg-primary-500 border border-primary-600 dark:border-primary-500 rounded-lg hover:opacity-80 transition-opacity disabled:opacity-50 disabled:cursor-not-allowed"
                  >
                    {isSubmitting ? t.creating : t.create}
                  </button>
                </div>
              </form>
            </div>
          </div>
        </div>,
    document.body
  );
}
