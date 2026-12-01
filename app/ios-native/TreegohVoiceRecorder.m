//
//  TreegohVoiceRecorder.m
//  Treegoh Native Long-Form Voice Recorder (AVFoundation)
//
//  Permite grabar notas de voz de larga duración (sin cortes a los pocos segundos),
//  con medición de nivel acústico en tiempo real para animar el cardumen de partículas
//  y restauración automática de la sesión de audio para reproducción por altavoz.
//

#import <Foundation/Foundation.h>
#import <AVFoundation/AVFoundation.h>
#import <React/RCTBridgeModule.h>

@interface TreegohVoiceRecorder : NSObject <RCTBridgeModule, AVAudioRecorderDelegate>

@property (nonatomic, strong, nullable) AVAudioRecorder *audioRecorder;
@property (nonatomic, strong, nullable) NSURL *recordingURL;
@property (nonatomic, assign) NSTimeInterval recordingStartTimestamp;

@end

@implementation TreegohVoiceRecorder

RCT_EXPORT_MODULE(TreegohVoiceRecorder);

+ (BOOL)requiresMainQueueSetup {
  return NO;
}

- (instancetype)init {
  self = [super init];
  if (self) {
    [[NSNotificationCenter defaultCenter] addObserver:self
                                             selector:@selector(handleAudioInterruption:)
                                                 name:AVAudioSessionInterruptionNotification
                                               object:[AVAudioSession sharedInstance]];
  }
  return self;
}

- (void)dealloc {
  [[NSNotificationCenter defaultCenter] removeObserver:self];
}

- (void)handleAudioInterruption:(NSNotification *)notification {
  NSDictionary *info = notification.userInfo;
  NSUInteger type = [info[AVAudioSessionInterruptionTypeKey] unsignedIntegerValue];
  if (type == AVAudioSessionInterruptionTypeBegan) {
    if (self.audioRecorder && self.audioRecorder.isRecording) {
      [self.audioRecorder pause];
    }
  } else if (type == AVAudioSessionInterruptionTypeEnded) {
    NSUInteger options = [info[AVAudioSessionInterruptionOptionKey] unsignedIntegerValue];
    if ((options & AVAudioSessionInterruptionOptionShouldResume) && self.audioRecorder) {
      [[AVAudioSession sharedInstance] setActive:YES error:nil];
      [self.audioRecorder record];
    }
  }
}

- (void)restorePlaybackAudioSession {
  AVAudioSession *session = [AVAudioSession sharedInstance];
  NSError *err = nil;
  [session setCategory:AVAudioSessionCategoryPlayback
           withOptions:AVAudioSessionCategoryOptionDuckOthers
                 error:&err];
  [session setActive:YES error:&err];
}

- (void)beginRecordingSessionWithResolve:(RCTPromiseResolveBlock)resolve
                                  reject:(RCTPromiseRejectBlock)reject {
  if (self.audioRecorder && self.audioRecorder.isRecording) {
    [self.audioRecorder stop];
    self.audioRecorder = nil;
  }

  AVAudioSession *session = [AVAudioSession sharedInstance];
  NSError *sessionError = nil;
  BOOL catOk = [session setCategory:AVAudioSessionCategoryPlayAndRecord
                        withOptions:(AVAudioSessionCategoryOptionDefaultToSpeaker |
                                     AVAudioSessionCategoryOptionAllowBluetoothA2DP)
                              error:&sessionError];
  if (!catOk || sessionError) {
    reject(@"AUDIO_SESSION_ERROR",
           sessionError.localizedDescription ?: @"No se pudo configurar la sesión de micrófono.",
           sessionError);
    return;
  }

  NSError *activeError = nil;
  [session setActive:YES error:&activeError];
  if (activeError) {
    reject(@"AUDIO_ACTIVE_ERROR",
           activeError.localizedDescription ?: @"No se pudo activar el micrófono.",
           activeError);
    return;
  }

  NSString *fileName = [NSString stringWithFormat:@"treegoh_voice_input_%lld.m4a",
                        (long long)([[NSDate date] timeIntervalSince1970] * 1000.0)];
  NSString *filePath = [NSTemporaryDirectory() stringByAppendingPathComponent:fileName];
  NSURL *fileURL = [NSURL fileURLWithPath:filePath];
  self.recordingURL = fileURL;

  NSDictionary *settings = @{
    AVFormatIDKey: @(kAudioFormatMPEG4AAC),
    AVSampleRateKey: @16000.0,
    AVNumberOfChannelsKey: @1,
    AVEncoderAudioQualityKey: @(AVAudioQualityMedium),
    AVEncoderBitRateKey: @32000,
  };

  NSError *recorderError = nil;
  AVAudioRecorder *recorder = [[AVAudioRecorder alloc] initWithURL:fileURL
                                                          settings:settings
                                                             error:&recorderError];
  if (!recorder || recorderError) {
    reject(@"RECORDER_INIT_ERROR",
           recorderError.localizedDescription ?: @"No se pudo inicializar el grabador de voz.",
           recorderError);
    return;
  }

  recorder.delegate = self;
  recorder.meteringEnabled = YES;

  if (![recorder prepareToRecord] || ![recorder record]) {
    reject(@"RECORDER_START_ERROR", @"No se pudo iniciar la grabación de audio.", nil);
    return;
  }

  self.audioRecorder = recorder;
  self.recordingStartTimestamp = [[NSDate date] timeIntervalSince1970];
  resolve(@{
    @"started": @YES,
    @"uri": fileURL.absoluteString ?: @"",
  });
}

RCT_EXPORT_METHOD(startRecording:(RCTPromiseResolveBlock)resolve
                  rejecter:(RCTPromiseRejectBlock)reject) {
  __weak typeof(self) weakSelf = self;
  void (^permissionHandler)(BOOL) = ^(BOOL granted) {
    dispatch_async(dispatch_get_main_queue(), ^{
      __strong typeof(weakSelf) strongSelf = weakSelf;
      if (!strongSelf) {
        reject(@"RECORDER_DEALLOC", @"Instancia liberada.", nil);
        return;
      }
      if (!granted) {
        reject(@"MIC_PERMISSION_DENIED",
               @"Necesitas permitir el acceso al micrófono en Ajustes para hablar con Treegoh.",
               nil);
        return;
      }
      [strongSelf beginRecordingSessionWithResolve:resolve reject:reject];
    });
  };

#if defined(__IPHONE_17_0) && __IPHONE_OS_VERSION_MAX_ALLOWED >= __IPHONE_17_0
  if (@available(iOS 17.0, *)) {
    [AVAudioApplication requestRecordPermissionWithCompletionHandler:permissionHandler];
    return;
  }
#endif
  [[AVAudioSession sharedInstance] requestRecordPermission:permissionHandler];
}

RCT_EXPORT_METHOD(getMetering:(RCTPromiseResolveBlock)resolve
                  rejecter:(RCTPromiseRejectBlock)reject) {
  if (!self.audioRecorder || !self.audioRecorder.isRecording) {
    resolve(@{
      @"isRecording": @NO,
      @"level": @(0.0),
      @"durationSec": @(0.0),
    });
    return;
  }

  [self.audioRecorder updateMeters];
  float avgPower = [self.audioRecorder averagePowerForChannel:0];
  float clamped = fmaxf(-55.0f, fminf(0.0f, avgPower));
  float normalizedLevel = (clamped + 55.0f) / 55.0f;
  NSTimeInterval duration = self.audioRecorder.currentTime;

  resolve(@{
    @"isRecording": @YES,
    @"level": @(normalizedLevel),
    @"durationSec": @(duration),
  });
}

RCT_EXPORT_METHOD(stopRecording:(RCTPromiseResolveBlock)resolve
                  rejecter:(RCTPromiseRejectBlock)reject) {
  if (!self.audioRecorder) {
    resolve(@{
      @"uri": @"",
      @"base64": @"",
      @"durationSec": @(0.0),
      @"mimeType": @"audio/m4a",
      @"sizeBytes": @(0),
    });
    return;
  }

  NSTimeInterval recorderDuration = self.audioRecorder.currentTime;
  NSTimeInterval wallDuration = self.recordingStartTimestamp > 0
      ? ([[NSDate date] timeIntervalSince1970] - self.recordingStartTimestamp)
      : 0.0;
  NSTimeInterval duration = recorderDuration > 0.2 ? recorderDuration : wallDuration;
  self.recordingStartTimestamp = 0.0;
  NSURL *fileURL = self.recordingURL;

  [self.audioRecorder stop];
  self.audioRecorder = nil;
  [self restorePlaybackAudioSession];

  if (!fileURL) {
    reject(@"NO_AUDIO_FILE", @"No se encontró el archivo de audio grabado.", nil);
    return;
  }

  NSError *readError = nil;
  NSData *audioData = [NSData dataWithContentsOfURL:fileURL options:0 error:&readError];
  if (!audioData || audioData.length == 0 || readError) {
    reject(@"AUDIO_READ_ERROR",
           readError.localizedDescription ?: @"No se pudo leer el audio grabado.",
           readError);
    return;
  }

  NSString *base64String = [audioData base64EncodedStringWithOptions:0];
  resolve(@{
    @"uri": fileURL.absoluteString ?: @"",
    @"base64": base64String ?: @"",
    @"durationSec": @(duration),
    @"mimeType": @"audio/m4a",
    @"sizeBytes": @(audioData.length),
  });
}

RCT_EXPORT_METHOD(cancelRecording:(RCTPromiseResolveBlock)resolve
                  rejecter:(RCTPromiseRejectBlock)reject) {
  if (self.audioRecorder) {
    [self.audioRecorder stop];
    self.audioRecorder = nil;
  }
  if (self.recordingURL) {
    [[NSFileManager defaultManager] removeItemAtURL:self.recordingURL error:nil];
    self.recordingURL = nil;
  }
  [self restorePlaybackAudioSession];
  resolve(@{ @"cancelled": @YES });
}

@end
