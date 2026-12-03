// components/comment/comment.js
Component({
  /**
   * 组件的属性列表
   */
  properties: {
    commentList: {
      type: null,
      value:[]
    },
    commentNum:Number,
    
  },

  /**
   * 组件的初始数据
   */
  data: {

  },

  /**
   * 组件的方法列表
   */
  methods: {
    /** 长按评论 → 抛给页面处理举报（累计 3 次自动进管理员审核队列） */
    onLongPress(e) {
      const commentId = e.currentTarget.dataset.id;
      if (!commentId) return;
      this.triggerEvent('report', { commentId });
    },
  }
})
