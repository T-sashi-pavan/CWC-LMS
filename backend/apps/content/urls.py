from django.urls import path

from . import views

urlpatterns = [
    path("agent/catalog/", views.AgentCatalogView.as_view()),
    path("mcp/", views.AgentMCPView.as_view()),
    path("roadmaps/", views.RoadmapList.as_view()),
    path("roadmaps/<slug:slug>/", views.RoadmapDetail.as_view()),
    path("interviews/", views.InterviewList.as_view()),
    path("jobs/", views.JobList.as_view()),
    path("offline-meets/", views.OfflineMeetList.as_view()),
    path("cron/check-sheets/", views.CronCheckSheetsView.as_view()),
    path("forms/submit/", views.GoogleFormSubmitView.as_view()),
    path("testimonials/", views.TestimonialList.as_view()),
    path("courses/members/", views.MemberCourses.as_view()),
    path("courses/sheet/", views.SheetCourseList.as_view()),
    path("lms/courses/", views.LMSCourseList.as_view()),
    path("lms/courses/<slug:slug>/", views.LMSCourseDetail.as_view()),
    path("lms/lessons/<str:lesson_id>/complete/", views.LMSLessonComplete.as_view()),
    path("lms/lessons/<str:lesson_id>/submit/", views.LMSLessonSubmit.as_view()),
    path("plans/", views.PlanList.as_view()),
]
