from django.urls import path
from . import views

urlpatterns = [
    path("", views.list_friends, name="list_friends"),
    path("messages/send/", views.send_message, name="send_message"),
    path("messages/share/", views.share_creation, name="share_creation"),
    path("messages/<str:friend_id>/", views.get_conversation, name="get_conversation"),

    path("requests/send/", views.send_request, name="send_request"),
    path("requests/accept/", views.accept_request, name="accept_request"),
    path("requests/reject/", views.reject_request, name="reject_request"),
    path("requests/incoming/", views.incoming_requests, name="incoming_requests"),
    path("requests/outgoing/", views.outgoing_requests, name="outgoing_requests"),
    path("remove/", views.remove_request, name="remove_request"),
]