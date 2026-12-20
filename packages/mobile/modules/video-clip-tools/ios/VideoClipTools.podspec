Pod::Spec.new do |s|
  s.name           = 'VideoClipTools'
  s.version        = '1.0.0'
  s.summary        = 'PitchChart Video Mode: lossless clip trimming, motion profile, focus lock, Wi-Fi check'
  s.description    = 'Local Expo module used by Video Mode Phase 1.'
  s.author         = ''
  s.homepage       = 'https://bvolante.com'
  s.license        = 'UNLICENSED'
  s.platforms      = { :ios => '15.1' }
  s.source         = { git: '' }
  s.static_framework = true

  s.dependency 'ExpoModulesCore'

  s.source_files = '**/*.{h,m,swift}'
end
