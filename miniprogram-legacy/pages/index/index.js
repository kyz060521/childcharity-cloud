function getRandomColor() {
  const rgb = []
  for (let i = 0; i < 3; ++i) {
    let color = Math.floor(Math.random() * 256).toString(16)
    color = color.length == 1 ? '0' + color : color
    rgb.push(color)
  }
  return '#' + rgb.join('')
}

Page({
  data: {
    videoDetail: {},
    videoId: 0,
    poster: '/image/7.jpeg',
    src: '',
    inputValue: '',
    isPlay: false,
    danmuBtn: true,
    lastClickTime: 0,
    danmuList: [
      {
        text: '第 1s 出现的弹幕',
        color: '#ff0000',
        time: 1
      },
      {
        text: '第 3s 出现的弹幕',
        color: '#ff00ff',
        time: 3
      },
      {
        text: '第 36s 出现的弹幕',
        color: '#ff00ff',
        time: 36
      }
    ],
    tabs: ["简介", "评论"],
    activeIndex: 0,
    videoRecommendList:[
      {
        poster:'/image/8.jpeg',
        title:'微信小程序组件',
        author:'用户1',
        viewCounts:18,
        commentCounts:98,
      },
      {
        poster:'/image/7.jpeg',
        title:'微信小程序基础容器',
        author:'用户2',
        viewCounts:18,
        commentCounts:98,
      },
      {
        poster:'/image/6.jpeg',
        title:'微信小程序框架',
        author:'用户3',
        viewCounts:18,
        commentCounts:98,
      },
      {
        poster:'/image/7.jpeg',
        title:'微信小程序API',
        author:'用户4',
        viewCounts:18,
        commentCounts:98,
      }
    ],
    commentNum: 99,
    commentList: [
      {
        "num": 44,
        "commentId": 23,
        "messageId": 22,
        "userId": "220118CK3F6DGSCH",
        "username": "用户1",
        "portrait": "/image/6.jpeg",
        "creatTime": "03-09",
        "commentDetail": "微信小程序开发，宠物医生主要包含医生和科普两个大的板块。",
        "replyList": [
          {
            "replyId": 34,
            "commentId": 23,
            "userId": "220118CK3F6DGSCH",
            "username": "用户2",
            "portrait": "/image/grill.jpeg",
            "toUsername": "用户1",
            "creatTime": "03-09",
            "replyDetail": "冲冲冲！！！"
          },
          {
            "replyId": 40,
            "commentId": 23,
            "userId": "220118CK3F6DGSCH",
            "username": "用户3",
            "portrait": "/image/8.jpeg",
            "toUsername": "用户1",
            "creatTime": "11-06",
            "replyDetail": "宠物医生来了"
          }
        ]
      },
      {
        "commentId": 31,
        "messageId": 22,
        "userId": "220118CK3F6DGSCH",
        "username": "用户4",
        "portrait": "/image/7.jpeg",
        "creatTime": "11-06",
        "commentDetail": "再来一条评论",
        "replyList": [
          {
            "replyId": 41,
            "commentId": 31,
            "userId": "220118CK3F6DGSCH",
            "username": "用户2",
            "portrait": "/image/grill.jpeg",
            "toUsername": "用户4",
            "creatTime": "11-06",
            "replyDetail": "回复一评论"
          }
        ]
      },
      {
        "commentId": 32,
        "messageId": 22,
        "userId": "220118CK3F6DGSCH",
        "username": "用户3",
        "portrait": "/image/8.jpeg",
        "creatTime": "11-06",
        "commentDetail": "时间一直倒数着《倒数》—— 邓紫棋",
        "replyList": []
      },
      {
        "commentId": 32,
        "messageId": 22,
        "userId": "220118CK3F6DGSCH",
        "username": "用户3",
        "portrait": "/image/8.jpeg",
        "creatTime": "11-06",
        "commentDetail": "再来一条评论",
        "replyList": [
          {
            "replyId": 42,
            "commentId": 32,
            "userId": "220118CK3F6DGSCH",
            "username": "用户1",
            "portrait": "/image/6.jpeg",
            "toUsername": "用户3",
            "creatTime": "11-06",
            "replyDetail": "回复00"
          },
          {
            "replyId": 43,
            "commentId": 32,
            "userId": "220118CK3F6DGSCH",
            "username": "用户4",
            "portrait": "/image/7.jpeg",
            "toUsername": "用户1",
            "creatTime": "11-06",
            "replyDetail": "回复01"
          }
        ]
      }
    ]
  },

  onReady: function() {
    this.videoContext = wx.createVideoContext('myVideo');
  },

  onLoad: function(options) {
    const videoId = parseInt(options.id); // 确保转换为数字
    this.setData({
      videoId: videoId
    });
    this.loadVideoDetail();
  },

  loadVideoDetail: function() {
    const videoId = this.data.videoId;
    const videoDetails = {
      1: {
        title: '课程1详细',
        description: '这里是课程1的详细内容',
        src: 'https://example.com/course-demo.mp4'
      },
      2: {
        title: '课程2详细',
        description: '这里是课程2的详细内容',
        src: 'https://example.com/course-demo.mp4'
      },
      3: {
        title: '课程3详细',
        description: '这里是课程3的详细内容',
        src: 'https://example.com/course-demo.mp4'
      }
    };

    this.setData({
      videoDetail: videoDetails[videoId] || {},
      src: videoDetails[videoId] ? videoDetails[videoId].src : ''
    });
  },

  danmuBtn: function() {
    this.setData({
      danmuBtn: !this.data.danmuBtn
    });
  },

  bindInputBlur: function(e) {
    this.setData({
      inputValue: e.detail.value
    });
  },

  bindSendDanmu: function() {
    this.videoContext.sendDanmu({
      text: this.data.inputValue,
      color: getRandomColor()
    });
  },

  bindPlay: function() {
    this.videoContext.play();
    this.setData({
      isPlay: true
    });
  },

  bindPause: function() {
    this.videoContext.pause();
    this.setData({
      isPlay: false
    });
  },

  doubleClickPlayAndPause: function(e) {
    const currentClickTime = e.timeStamp;
    const lastClickTime = this.data.lastClickTime;
    if (lastClickTime != 0) {
      if (currentClickTime - lastClickTime < 350) {
        const isPlay = this.data.isPlay;
        if (isPlay) {
          this.bindPause();
        } else {
          this.bindPlay();
        }
      }
    }
    this.setData({
      lastClickTime: currentClickTime
    });
  },

  videoErrorCallback: function(e) {
    console.log('视频错误信息:');
    console.log(e.detail.errMsg);
  },

  tabClick: function(e) {
    const current = e.currentTarget.id;
    this.setData({
      activeIndex: current
    });
  },

  change: function(e) {
    this.setData({
      activeIndex: e.detail.current
    });
  }
})
