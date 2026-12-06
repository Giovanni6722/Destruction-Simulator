from django.urls import path
from . import views

urlpatterns = [
    path("", views.list_friends, name="list_friends"),
    path("messages/send/", views.send_message, name="send_message"),
    path("messages/share/", views.share_creation, name="share_creation"),
    path("messages/<str:friend_id>/", views.get_conversation, name="get_conversation"),
]