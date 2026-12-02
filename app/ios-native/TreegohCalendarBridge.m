//
//  TreegohCalendarBridge.m
//  Treegoh Native iOS Calendar, Apple Reminders & Local Notifications Bridge
//
//  Conecta Treegoh y el Asistente Multifuncional directamente con:
//  - Calendario del iPhone (EventKit EKEvent)
//  - Recordatorios de Apple (EventKit EKReminder)
//  - Notificaciones y alarmas locales de iOS (UNUserNotificationCenter)
//  - Lectura pasiva de próximos eventos y recordatorios (si el usuario ya otorgó permiso)
//

#import <Foundation/Foundation.h>
#import <EventKit/EventKit.h>
#import <UserNotifications/UserNotifications.h>
#import <React/RCTBridgeModule.h>

@interface TreegohCalendarBridge : NSObject <RCTBridgeModule>

@property (nonatomic, strong) EKEventStore *eventStore;

@end

@implementation TreegohCalendarBridge

RCT_EXPORT_MODULE(TreegohCalendarBridge);

+ (BOOL)requiresMainQueueSetup {
  return NO;
}

- (instancetype)init {
  self = [super init];
  if (self) {
    _eventStore = [[EKEventStore alloc] init];
  }
  return self;
}

- (BOOL)hasFullAccessForEntityType:(EKEntityType)entityType {
  EKAuthorizationStatus status = [EKEventStore authorizationStatusForEntityType:entityType];
#if defined(__IPHONE_17_0) && __IPHONE_OS_VERSION_MAX_ALLOWED >= __IPHONE_17_0
  if (@available(iOS 17.0, *)) {
    return status == EKAuthorizationStatusFullAccess;
  }
#endif
  return status == EKAuthorizationStatusAuthorized;
}

- (BOOL)hasWriteAccessForEntityType:(EKEntityType)entityType {
  EKAuthorizationStatus status = [EKEventStore authorizationStatusForEntityType:entityType];
#if defined(__IPHONE_17_0) && __IPHONE_OS_VERSION_MAX_ALLOWED >= __IPHONE_17_0
  if (@available(iOS 17.0, *)) {
    return status == EKAuthorizationStatusFullAccess || status == EKAuthorizationStatusWriteOnly;
  }
#endif
  return status == EKAuthorizationStatusAuthorized;
}

- (void)requestEventAccessWithCompletion:(void (^)(BOOL granted, NSError * _Nullable error))completion {
  if ([self hasWriteAccessForEntityType:EKEntityTypeEvent]) {
    completion(YES, nil);
    return;
  }
#if defined(__IPHONE_17_0) && __IPHONE_OS_VERSION_MAX_ALLOWED >= __IPHONE_17_0
  if (@available(iOS 17.0, *)) {
    [self.eventStore requestFullAccessToEventsWithCompletion:completion];
    return;
  }
#endif
  [self.eventStore requestAccessToEntityType:EKEntityTypeEvent completion:completion];
}

- (void)requestReminderAccessWithCompletion:(void (^)(BOOL granted, NSError * _Nullable error))completion {
  if ([self hasFullAccessForEntityType:EKEntityTypeReminder]) {
    completion(YES, nil);
    return;
  }
#if defined(__IPHONE_17_0) && __IPHONE_OS_VERSION_MAX_ALLOWED >= __IPHONE_17_0
  if (@available(iOS 17.0, *)) {
    [self.eventStore requestFullAccessToRemindersWithCompletion:completion];
    return;
  }
#endif
  [self.eventStore requestAccessToEntityType:EKEntityTypeReminder completion:completion];
}

RCT_EXPORT_METHOD(createCalendarEvent:(NSString *)title
                  notes:(NSString *)notes
                  startTimestampMs:(double)startTimestampMs
                  durationMinutes:(double)durationMinutes
                  alarmMinutesBefore:(double)alarmMinutesBefore
                  resolver:(RCTPromiseResolveBlock)resolve
                  rejecter:(RCTPromiseRejectBlock)reject) {
  __weak typeof(self) weakSelf = self;
  [self requestEventAccessWithCompletion:^(BOOL granted, NSError * _Nullable error) {
    __strong typeof(weakSelf) strongSelf = weakSelf;
    if (!strongSelf || !granted) {
      resolve(@{
        @"ok": @NO,
        @"reason": error.localizedDescription ?: @"Permiso de Calendario no concedido."
      });
      return;
    }

    EKCalendar *calendar = [strongSelf.eventStore defaultCalendarForNewEvents];
    if (!calendar) {
      resolve(@{ @"ok": @NO, @"reason": @"No se encontró un calendario predeterminado en el iPhone." });
      return;
    }

    NSDate *startDate = [NSDate dateWithTimeIntervalSince1970:(startTimestampMs / 1000.0)];
    NSTimeInterval durSec = MAX(15.0, durationMinutes) * 60.0;
    NSDate *endDate = [startDate dateByAddingTimeInterval:durSec];

    EKEvent *event = [EKEvent eventWithEventStore:strongSelf.eventStore];
    event.calendar = calendar;
    event.title = title.length > 0 ? title : @"Cuidado botánico · Treegoh";
    event.notes = notes ?: @"";
    event.startDate = startDate;
    event.endDate = endDate;

    NSTimeInterval alarmOffset = -MAX(0.0, alarmMinutesBefore) * 60.0;
    [event addAlarm:[EKAlarm alarmWithRelativeOffset:alarmOffset]];

    NSError *saveError = nil;
    BOOL saved = [strongSelf.eventStore saveEvent:event span:EKSpanThisEvent commit:YES error:&saveError];
    if (!saved || saveError) {
      resolve(@{
        @"ok": @NO,
        @"reason": saveError.localizedDescription ?: @"No se pudo guardar el evento en Calendario."
      });
      return;
    }

    resolve(@{
      @"ok": @YES,
      @"eventId": event.eventIdentifier ?: @""
    });
  }];
}

RCT_EXPORT_METHOD(createReminder:(NSString *)title
                  notes:(NSString *)notes
                  dueTimestampMs:(double)dueTimestampMs
                  resolver:(RCTPromiseResolveBlock)resolve
                  rejecter:(RCTPromiseRejectBlock)reject) {
  __weak typeof(self) weakSelf = self;
  [self requestReminderAccessWithCompletion:^(BOOL granted, NSError * _Nullable error) {
    __strong typeof(weakSelf) strongSelf = weakSelf;
    if (!strongSelf || !granted) {
      resolve(@{
        @"ok": @NO,
        @"reason": error.localizedDescription ?: @"Permiso de Recordatorios no concedido."
      });
      return;
    }

    EKCalendar *remCalendar = [strongSelf.eventStore defaultCalendarForNewReminders];
    if (!remCalendar) {
      resolve(@{ @"ok": @NO, @"reason": @"No se encontró una lista predeterminada en Recordatorios." });
      return;
    }

    NSDate *dueDate = [NSDate dateWithTimeIntervalSince1970:(dueTimestampMs / 1000.0)];
    NSCalendar *greg = [NSCalendar currentCalendar];
    NSDateComponents *comps = [greg components:(NSCalendarUnitYear |
                                                NSCalendarUnitMonth |
                                                NSCalendarUnitDay |
                                                NSCalendarUnitHour |
                                                NSCalendarUnitMinute)
                                      fromDate:dueDate];

    EKReminder *reminder = [EKReminder reminderWithEventStore:strongSelf.eventStore];
    reminder.calendar = remCalendar;
    reminder.title = title.length > 0 ? title : @"Seguimiento botánico · Treegoh";
    reminder.notes = notes ?: @"";
    reminder.dueDateComponents = comps;
    [reminder addAlarm:[EKAlarm alarmWithAbsoluteDate:dueDate]];

    NSError *saveError = nil;
    BOOL saved = [strongSelf.eventStore saveReminder:reminder commit:YES error:&saveError];
    if (!saved || saveError) {
      resolve(@{
        @"ok": @NO,
        @"reason": saveError.localizedDescription ?: @"No se pudo guardar en Recordatorios."
      });
      return;
    }

    resolve(@{
      @"ok": @YES,
      @"reminderId": reminder.calendarItemIdentifier ?: @""
    });
  }];
}

RCT_EXPORT_METHOD(scheduleLocalNotification:(NSString *)identifier
                  title:(NSString *)title
                  body:(NSString *)body
                  fireTimestampMs:(double)fireTimestampMs
                  resolver:(RCTPromiseResolveBlock)resolve
                  rejecter:(RCTPromiseRejectBlock)reject) {
  UNUserNotificationCenter *center = [UNUserNotificationCenter currentNotificationCenter];
  UNAuthorizationOptions opts = (UNAuthorizationOptionAlert | UNAuthorizationOptionSound | UNAuthorizationOptionBadge);

  [center requestAuthorizationWithOptions:opts completionHandler:^(BOOL granted, NSError * _Nullable error) {
    if (!granted) {
      resolve(@{
        @"ok": @NO,
        @"reason": error.localizedDescription ?: @"Permiso de notificaciones no concedido."
      });
      return;
    }

    NSDate *fireDate = [NSDate dateWithTimeIntervalSince1970:(fireTimestampMs / 1000.0)];
    NSTimeInterval interval = [fireDate timeIntervalSinceNow];
    if (interval < 5.0) {
      interval = 10.0;
    }

    UNMutableNotificationContent *content = [[UNMutableNotificationContent alloc] init];
    content.title = title.length > 0 ? title : @"Treegoh · Recordatorio Botánico";
    content.body = body ?: @"";
    content.sound = [UNNotificationSound defaultSound];

    UNTimeIntervalNotificationTrigger *trigger =
        [UNTimeIntervalNotificationTrigger triggerWithTimeInterval:interval repeats:NO];
    NSString *reqId = identifier.length > 0 ? identifier : [[NSUUID UUID] UUIDString];
    UNNotificationRequest *request =
        [UNNotificationRequest requestWithIdentifier:reqId content:content trigger:trigger];

    [center addNotificationRequest:request withCompletionHandler:^(NSError * _Nullable addErr) {
      if (addErr) {
        resolve(@{ @"ok": @NO, @"reason": addErr.localizedDescription ?: @"Error al programar notificación." });
      } else {
        resolve(@{ @"ok": @YES, @"notificationId": reqId });
      }
    }];
  }];
}

RCT_EXPORT_METHOD(listUpcomingAgenda:(double)daysAhead
                  resolver:(RCTPromiseResolveBlock)resolve
                  rejecter:(RCTPromiseRejectBlock)reject) {
  NSMutableArray *eventsOut = [NSMutableArray array];
  NSMutableArray *remindersOut = [NSMutableArray array];

  NSISO8601DateFormatter *isoFmt = [[NSISO8601DateFormatter alloc] init];
  NSDate *now = [NSDate date];
  NSDate *endDate = [now dateByAddingTimeInterval:(MAX(1.0, daysAhead) * 86400.0)];

  BOOL canReadEvents = [self hasFullAccessForEntityType:EKEntityTypeEvent];
  BOOL canReadReminders = [self hasFullAccessForEntityType:EKEntityTypeReminder];

  if (canReadEvents) {
    NSPredicate *evPred = [self.eventStore predicateForEventsWithStartDate:now endDate:endDate calendars:nil];
    NSArray<EKEvent *> *foundEvents = [self.eventStore eventsMatchingPredicate:evPred];
    NSUInteger limit = MIN(foundEvents.count, 15);
    for (NSUInteger i = 0; i < limit; i++) {
      EKEvent *ev = foundEvents[i];
      [eventsOut addObject:@{
        @"title": ev.title ?: @"",
        @"startIso": ev.startDate ? [isoFmt stringFromDate:ev.startDate] : @"",
        @"notes": ev.notes ?: @""
      }];
    }
  }

  if (canReadReminders) {
    NSPredicate *remPred = [self.eventStore predicateForIncompleteRemindersWithDueDateStarting:nil
                                                                                        ending:endDate
                                                                                     calendars:nil];
    [self.eventStore fetchRemindersMatchingPredicate:remPred completion:^(NSArray<EKReminder *> * _Nullable reminders) {
      NSUInteger limit = MIN(reminders.count, 15);
      for (NSUInteger i = 0; i < limit; i++) {
        EKReminder *rem = reminders[i];
        NSDate *due = rem.dueDateComponents ? [[NSCalendar currentCalendar] dateFromComponents:rem.dueDateComponents] : nil;
        [remindersOut addObject:@{
          @"title": rem.title ?: @"",
          @"dueIso": due ? [isoFmt stringFromDate:due] : @"",
          @"notes": rem.notes ?: @""
        }];
      }
      resolve(@{
        @"calendarAuthorized": @(canReadEvents),
        @"remindersAuthorized": @(canReadReminders),
        @"events": eventsOut,
        @"reminders": remindersOut
      });
    }];
    return;
  }

  resolve(@{
    @"calendarAuthorized": @(canReadEvents),
    @"remindersAuthorized": @(canReadReminders),
    @"events": eventsOut,
    @"reminders": remindersOut
  });
}

@end
